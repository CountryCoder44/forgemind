import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  runMemoryAddCommand,
  runMemoryDeleteCommand,
  runMemoryEditCommand,
  runMemoryExportCommand,
  runMemoryForgetCommand,
  runMemoryImportCommand,
  runMemoryListCommand,
  runMemoryReactivateCommand,
  runMemoryShowCommand,
  runMemorySuggestCommand
} from "../../src/commands/memory.js";
import { FirebackConfigSchema, type FirebackConfig } from "../../src/config.js";
import { getMemory, getProjectByRootPath, listMemoriesForProject, openDatabase } from "../../src/database/index.js";
import { MemoryNotFoundError } from "../../src/memory/errors.js";
import { OllamaClient } from "../../src/ollama-client.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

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

async function readAppDataDbMemories(appDataDir: string, repoPath: string) {
  const db = await openDatabase(appDataDir);
  try {
    const project = getProjectByRootPath(db, repoPath);
    return project ? listMemoriesForProject(db, project.id, { includeInactive: true }) : [];
  } finally {
    db.close();
  }
}

describe("memory commands (end-to-end with a fixture repo)", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/index.ts": "export const x = 1;\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-memory-command-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(async () => {
    consoleLogSpy.mockRestore();
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("add: saves nothing when the user declines, saves when approved", async () => {
    await runMemoryAddCommand(
      { repoOverride: repo.dir, text: "Use TypeScript strict mode.", category: "architecture-decisions" },
      async () => "n"
    );
    expect(await readAppDataDbMemories(appDataDir, repo.dir)).toHaveLength(0);

    await runMemoryAddCommand(
      {
        repoOverride: repo.dir,
        text: "Use TypeScript strict mode.",
        category: "architecture-decisions",
        confidence: "high",
        relatedFiles: ["tsconfig.base.json"]
      },
      async () => "y"
    );

    const memories = await readAppDataDbMemories(appDataDir, repo.dir);
    expect(memories).toHaveLength(1);
    expect(memories[0]?.text).toBe("Use TypeScript strict mode.");
    expect(memories[0]?.source).toBe("user");
    expect(memories[0]?.confidence).toBe("high");
    expect(memories[0]?.relatedFiles).toEqual(["tsconfig.base.json"]);
  });

  it("list/show/edit/forget/reactivate/delete round-trip against a single record", async () => {
    await runMemoryAddCommand(
      { repoOverride: repo.dir, text: "Original text.", category: "user-preferences" },
      async () => "y"
    );
    const [created] = await readAppDataDbMemories(appDataDir, repo.dir);
    const id = created!.id;

    await runMemoryListCommand({ repoOverride: repo.dir });
    expect(consoleLogSpy.mock.calls.some((call) => String(call[0]).includes("Original text."))).toBe(true);

    await runMemoryShowCommand(id);
    expect(consoleLogSpy.mock.calls.some((call) => String(call[0]).includes("Original text."))).toBe(true);

    await runMemoryEditCommand({ id, text: "Revised text.", category: "known-technical-debt" });
    const db1 = await openDatabase(appDataDir);
    expect(getMemory(db1, id)?.text).toBe("Revised text.");
    expect(getMemory(db1, id)?.category).toBe("known-technical-debt");
    db1.close();

    await runMemoryForgetCommand(id);
    const db2 = await openDatabase(appDataDir);
    expect(getMemory(db2, id)?.active).toBe(false);
    db2.close();

    // Forgotten records are excluded from a default list.
    await runMemoryListCommand({ repoOverride: repo.dir });
    expect(consoleLogSpy.mock.calls.some((call) => String(call[0]).includes("No memory records"))).toBe(true);

    await runMemoryReactivateCommand(id);
    const db3 = await openDatabase(appDataDir);
    expect(getMemory(db3, id)?.active).toBe(true);
    db3.close();

    await runMemoryDeleteCommand(id, async () => "n");
    const db4 = await openDatabase(appDataDir);
    expect(getMemory(db4, id)).toBeDefined();
    db4.close();

    await runMemoryDeleteCommand(id, async () => "y");
    const db5 = await openDatabase(appDataDir);
    expect(getMemory(db5, id)).toBeUndefined();
    db5.close();
  });

  it("show/edit/forget throw MemoryNotFoundError for an unknown id", async () => {
    await expect(runMemoryShowCommand(999)).rejects.toThrow(MemoryNotFoundError);
    await expect(runMemoryEditCommand({ id: 999, text: "x" })).rejects.toThrow(MemoryNotFoundError);
    await expect(runMemoryForgetCommand(999)).rejects.toThrow(MemoryNotFoundError);
  });

  it("suggest: asks the model to classify a note and saves only on approval", async () => {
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

    await runMemorySuggestCommand(
      client,
      config,
      { repoOverride: repo.dir, note: "we decided to never log api keys anywhere" },
      async () => "y"
    );

    const memories = await readAppDataDbMemories(appDataDir, repo.dir);
    expect(memories).toHaveLength(1);
    expect(memories[0]?.category).toBe("security-rules");
    expect(memories[0]?.source).toBe("assistant");
  });

  it("export then import (JSON) round-trips memory records into a fresh project", async () => {
    await runMemoryAddCommand(
      { repoOverride: repo.dir, text: "Fact one.", category: "architecture-decisions", confidence: "high" },
      async () => "y"
    );
    await runMemoryAddCommand(
      { repoOverride: repo.dir, text: "Fact two.", category: "security-rules" },
      async () => "y"
    );

    const exportPath = path.join(appDataDir, "export.json");
    await runMemoryExportCommand({ repoOverride: repo.dir, outPath: exportPath, format: "json" });

    const otherRepo = await createFixtureRepo({ "README.md": "# other\n" });
    try {
      await runMemoryImportCommand({ repoOverride: otherRepo.dir, inPath: exportPath, format: "json" }, async () => "y");
      const imported = await readAppDataDbMemories(appDataDir, otherRepo.dir);
      expect(imported.map((m) => m.text).sort()).toEqual(["Fact one.", "Fact two."]);
    } finally {
      await otherRepo.cleanup();
    }
  });

  it("export then import (Markdown) round-trips category and text", async () => {
    await runMemoryAddCommand(
      { repoOverride: repo.dir, text: "Use TypeScript strict mode.", category: "coding-conventions" },
      async () => "y"
    );

    const exportPath = path.join(appDataDir, "export.md");
    await runMemoryExportCommand({ repoOverride: repo.dir, outPath: exportPath, format: "markdown" });

    const otherRepo = await createFixtureRepo({ "README.md": "# other\n" });
    try {
      await runMemoryImportCommand({ repoOverride: otherRepo.dir, inPath: exportPath, format: "markdown" }, async () => "y");
      const imported = await readAppDataDbMemories(appDataDir, otherRepo.dir);
      expect(imported).toHaveLength(1);
      expect(imported[0]?.category).toBe("coding-conventions");
      expect(imported[0]?.text).toBe("Use TypeScript strict mode.");
      expect(imported[0]?.source).toBe("import");
    } finally {
      await otherRepo.cleanup();
    }
  });

  it("import: declining leaves the database untouched", async () => {
    const exportPath = path.join(appDataDir, "export.json");
    await fs.writeFile(
      exportPath,
      JSON.stringify([{ category: "user-preferences", text: "Should not be saved.", source: "user", relatedFiles: [] }]),
      "utf8"
    );

    await runMemoryImportCommand({ repoOverride: repo.dir, inPath: exportPath, format: "json" }, async () => "n");
    expect(await readAppDataDbMemories(appDataDir, repo.dir)).toHaveLength(0);
  });
});
