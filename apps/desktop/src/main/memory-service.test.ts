import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { FirebackConfigSchema, type FirebackConfig } from "@fireback/cli/dist/config.js";
import { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import {
  addMemory,
  confirmMemoryImport,
  editMemory,
  exportMemoriesToPath,
  listMemories,
  previewMemoryImport,
  removeMemory,
  setMemoryActiveState,
  suggestMemory
} from "./memory-service.js";

function makeChatStreamResponse(assistantContent: string): Response {
  const encoder = new TextEncoder();
  const chunk = JSON.stringify({ model: "test-model", message: { role: "assistant", content: assistantContent }, done: false });
  const done = JSON.stringify({ model: "test-model", done: true });
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`${chunk}\n`));
      controller.enqueue(encoder.encode(`${done}\n`));
      controller.close();
    }
  });
  return new Response(stream, { status: 200 });
}

describe("memory-service", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/index.ts": "export const a = 1;\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-memory-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("addMemory creates a project on first use and listMemories reflects it", async () => {
    const created = await addMemory(repo.dir, { category: "architecture-decisions", text: "Use strict mode." }, "user");
    expect(created.source).toBe("user");
    expect(created.active).toBe(true);

    const list = await listMemories(repo.dir);
    expect(list.map((m) => m.id)).toEqual([created.id]);
  });

  it("listMemories filters by category and includeInactive", async () => {
    await addMemory(repo.dir, { category: "user-preferences", text: "A" }, "user");
    const target = await addMemory(repo.dir, { category: "security-rules", text: "B" }, "user");

    expect((await listMemories(repo.dir, { category: "security-rules" })).map((m) => m.id)).toEqual([target.id]);

    await setMemoryActiveState(target.id, false);
    expect(await listMemories(repo.dir)).toHaveLength(1);
    expect(await listMemories(repo.dir, { includeInactive: true })).toHaveLength(2);
  });

  it("editMemory updates fields and throws MemoryNotFoundError for an unknown id", async () => {
    const created = await addMemory(repo.dir, { category: "user-preferences", text: "Original" }, "user");
    const updated = await editMemory(created.id, { text: "Revised", confidence: "high" });
    expect(updated.text).toBe("Revised");
    expect(updated.confidence).toBe("high");

    await expect(editMemory(999, { text: "x" })).rejects.toThrow(/no memory record/i);
  });

  it("removeMemory deletes the record and throws for an unknown id", async () => {
    const created = await addMemory(repo.dir, { category: "user-preferences", text: "Original" }, "user");
    await removeMemory(created.id);
    expect(await listMemories(repo.dir, { includeInactive: true })).toHaveLength(0);
    await expect(removeMemory(999)).rejects.toThrow(/no memory record/i);
  });

  it("suggestMemory asks the model and logs an audit entry without saving anything", async () => {
    const proposalJson = JSON.stringify({
      category: "security-rules",
      text: "Never log API keys.",
      relatedFiles: [],
      confidence: "high"
    });
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(proposalJson));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    const config: FirebackConfig = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });

    const proposal = await suggestMemory(client, config, repo.dir, "never log api keys");
    expect(proposal.category).toBe("security-rules");
    expect(proposal.text).toBe("Never log API keys.");

    expect(await listMemories(repo.dir, { includeInactive: true })).toHaveLength(0);

    const { readAuditEntries } = await import("@fireback/cli/dist/audit-log.js");
    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("model-interaction");
  });

  it("exports then imports (preview + confirm) round-trip records into a different project", async () => {
    await addMemory(repo.dir, { category: "coding-conventions", text: "Use TypeScript strict mode.", relatedFiles: ["tsconfig.json"] }, "user");

    const exportPath = path.join(appDataDir, "export.json");
    const count = await exportMemoriesToPath(repo.dir, exportPath, "json");
    expect(count).toBe(1);

    const otherRepo = await createFixtureRepo({ "README.md": "# other\n" });
    try {
      const records = await previewMemoryImport(exportPath, "json");
      expect(records).toHaveLength(1);
      expect(records[0]?.text).toBe("Use TypeScript strict mode.");

      const imported = await confirmMemoryImport(otherRepo.dir, records);
      expect(imported).toBe(1);

      const list = await listMemories(otherRepo.dir);
      expect(list.map((m) => m.text)).toEqual(["Use TypeScript strict mode."]);
    } finally {
      await otherRepo.cleanup();
    }
  });
});
