import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAuditEntries } from "../../src/audit-log.js";
import { runPatchCore } from "../../src/commands/patch-core.js";
import { FirebackConfigSchema, type FirebackConfig } from "../../src/config.js";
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

describe("runPatchCore", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-patch-core-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("returns validation results (valid and invalid) and logs exactly one audit entry", async () => {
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

    const core = await runPatchCore(client, config, { task: "Fix login", repoOverride: repo.dir });

    expect(core.repoPath.length).toBeGreaterThan(0);
    expect(core.model).toBe("test-model");
    expect(core.results).toHaveLength(1);
    expect(core.results[0]?.status).toBe("valid");
    expect(core.results[0]?.diff).toContain("+  return validateSession(user);");

    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("model-interaction");
  });

  it("retries once and logs a single audit entry even when nothing ends up valid", async () => {
    const staleProposal = JSON.stringify({
      summary: "Guessing",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "this text is not in the file",
          replacementExcerpt: "x",
          explanation: "guess",
          confidence: "low"
        }
      ]
    });
    const fetchMock = vi.fn().mockImplementation(async () => makeChatStreamResponse(staleProposal));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const core = await runPatchCore(client, config, { task: "Fix login", repoOverride: repo.dir });

    expect(core.results.every((r) => r.status !== "valid")).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2); // MAX_GENERATION_ROUNDS retried once, since nothing was valid

    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
  });

  it("always includes focusContext items, ahead of any hybrid-searched context", async () => {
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

    const core = await runPatchCore(client, config, {
      task: "Fix the selected login function",
      repoOverride: repo.dir,
      focusContext: [{ path: "src/auth.ts", startLine: 1, endLine: 3, content: "export function login(user) {\n  return true;\n}" }]
    });

    expect(core.contextItems[0]?.reason).toBe("focus of this task");
    expect(core.contextItems[0]?.path).toBe("src/auth.ts");

    const requestBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      messages: { role: string; content: string }[];
    };
    const userMessage = requestBody.messages.find((m) => m.role === "user");
    expect(userMessage?.content).toContain("export function login(user)");
  });
});
