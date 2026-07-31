import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runPatchCommand } from "../../src/commands/patch.js";
import { FirebackConfigSchema, type FirebackConfig } from "../../src/config.js";
import { insertMemory, openDatabase } from "../../src/database/index.js";
import { upsertProject } from "../../src/database/projects.js";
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

describe("runPatchCommand (end-to-end with a fixture repo)", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-patch-command-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(async () => {
    consoleLogSpy.mockRestore();
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("proposes, validates, and (on approval) saves a patch - without ever writing to the repository", async () => {
    const proposalJson = JSON.stringify({
      summary: "Fix login to validate the session.",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return validateSession(user);",
          explanation: "Actually check the session instead of always succeeding",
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

    const originalFileContent = await fs.readFile(path.join(repo.dir, "src/auth.ts"), "utf8");

    await runPatchCommand(client, config, { task: "Fix login", repoOverride: repo.dir }, async () => "y");

    // The repository file itself must be untouched - patch proposal never applies anything.
    const afterFileContent = await fs.readFile(path.join(repo.dir, "src/auth.ts"), "utf8");
    expect(afterFileContent).toBe(originalFileContent);

    const patchesDir = path.join(appDataDir, "patches");
    const savedFiles = await fs.readdir(patchesDir);
    expect(savedFiles).toHaveLength(1);

    const saved = JSON.parse(await fs.readFile(path.join(patchesDir, savedFiles[0]!), "utf8"));
    expect(saved.patches).toHaveLength(1);
    expect(saved.patches[0].path).toBe("src/auth.ts");
    expect(saved.patches[0].diff).toContain("+  return validateSession(user);");
  });

  it("saves nothing when the user rejects every patch", async () => {
    const proposalJson = JSON.stringify({
      summary: "Fix login to validate the session.",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return validateSession(user);",
          explanation: "Actually check the session instead of always succeeding",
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

    await runPatchCommand(client, config, { task: "Fix login", repoOverride: repo.dir }, async () => "n");

    const patchesDir = path.join(appDataDir, "patches");
    const exists = await fs
      .readdir(patchesDir)
      .then(() => true)
      .catch(() => false);
    expect(exists).toBe(false);
  });

  it("includes active project memory in the system prompt sent to the model", async () => {
    const db = await openDatabase(appDataDir);
    const project = upsertProject(db, repo.dir);
    insertMemory(db, {
      projectId: project.id,
      category: "coding-conventions",
      text: "Use TypeScript strict mode across the repo.",
      source: "user"
    });
    db.close();

    const proposalJson = JSON.stringify({
      summary: "Fix login to validate the session.",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return validateSession(user);",
          explanation: "Actually check the session instead of always succeeding",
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

    await runPatchCommand(client, config, { task: "Fix login", repoOverride: repo.dir }, async () => "n");

    const requestBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      messages: { role: string; content: string }[];
    };
    const systemMessage = requestBody.messages.find((m) => m.role === "system");
    expect(systemMessage?.content).toContain("PROJECT MEMORY");
    expect(systemMessage?.content).toContain("[coding-conventions] Use TypeScript strict mode across the repo.");
  });
});
