import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { FirebackConfigSchema, type FirebackConfig } from "@fireback/cli/dist/config.js";
import { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import { proposePatch } from "./patch-service.js";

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

describe("proposePatch", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-patch-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });

    const { saveState } = await import("@fireback/cli/dist/app-data.js");
    await saveState(appDataDir, { lastOpenedRepoPath: repo.dir });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("returns a trimmed proposal summary including the repo path and diff for valid patches", async () => {
    const proposalJson = JSON.stringify({
      summary: "Fix login to validate the session.",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return validateSession(user);",
          explanation: "Actually check the session",
          confidence: "high"
        }
      ]
    });
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(proposalJson));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const proposal = await proposePatch(client, config, "Fix login");

    expect(proposal.summary).toBe("Fix login to validate the session.");
    expect(proposal.model).toBe("test-model");
    expect(proposal.repoPath.length).toBeGreaterThan(0);
    expect(proposal.patches).toHaveLength(1);
    expect(proposal.patches[0]?.status).toBe("valid");
    expect(proposal.patches[0]?.diff).toContain("+  return validateSession(user);");
  });
});
