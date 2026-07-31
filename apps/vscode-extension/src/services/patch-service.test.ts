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
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-vscode-patch-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("returns a validated proposal for the given repo path", async () => {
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

    const result = await proposePatch(client, config, "Fix login", repo.dir);

    expect(result.summary).toBe("Fix login to validate the session.");
    expect(result.model).toBe("test-model");
    expect(result.repoPath).toBe(repo.dir);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]?.status).toBe("valid");
    expect(result.results[0]?.diff).toContain("+  return validateSession(user);");
  });

  it("always includes focusContext items, ahead of any hybrid-searched context", async () => {
    const proposalJson = JSON.stringify({
      summary: "No-op.",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return true; // reviewed",
          explanation: "noop",
          confidence: "low"
        }
      ]
    });
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(proposalJson));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const result = await proposePatch(client, config, "Fix login", repo.dir, [
      { path: "src/auth.ts", startLine: 1, endLine: 3, content: "export function login(user) {\n  return true;\n}" }
    ]);

    expect(result.contextItems[0]?.reason).toBe("focus of this task");
  });
});
