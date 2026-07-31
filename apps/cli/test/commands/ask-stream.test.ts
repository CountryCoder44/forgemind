import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAskStream } from "../../src/commands/ask-stream.js";
import { FirebackConfigSchema, type FirebackConfig } from "../../src/config.js";
import { insertMemory, openDatabase } from "../../src/database/index.js";
import { upsertProject } from "../../src/database/projects.js";
import { readAuditEntries } from "../../src/audit-log.js";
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

describe("runAskStream", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-ask-stream-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("yields a context event, then token events, then a done event, and logs the interaction", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse("It is handled in src/auth.ts."));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const events = [];
    for await (const event of runAskStream(client, config, { prompt: "login", repoOverride: repo.dir })) {
      events.push(event);
    }

    expect(events[0]?.type).toBe("context");
    const tokenEvents = events.filter((e) => e.type === "token");
    expect(tokenEvents.map((e) => (e.type === "token" ? e.content : "")).join("")).toBe("It is handled in src/auth.ts.");
    const doneEvent = events.at(-1);
    expect(doneEvent?.type).toBe("done");
    expect(doneEvent?.type === "done" && doneEvent.model).toBe("test-model");

    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("model-interaction");
  });

  it("includes active project memory in the system prompt sent to the model", async () => {
    const db = await openDatabase(appDataDir);
    const project = upsertProject(db, repo.dir);
    insertMemory(db, {
      projectId: project.id,
      category: "architecture-decisions",
      text: "Use TypeScript strict mode across the repo.",
      source: "user"
    });
    db.close();

    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse("ok"));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    for await (const _event of runAskStream(client, config, { prompt: "login", repoOverride: repo.dir })) {
      // drain
    }

    const requestBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      messages: { role: string; content: string }[];
    };
    const systemMessage = requestBody.messages.find((m) => m.role === "system");
    expect(systemMessage?.content).toContain("[architecture-decisions] Use TypeScript strict mode across the repo.");
  });

  it("skips hybrid retrieval and uses explicitContext verbatim when provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse("It returns true unconditionally."));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const events = [];
    for await (const event of runAskStream(client, config, {
      prompt: "What does this do?",
      repoOverride: repo.dir,
      explicitContext: [{ path: "src/auth.ts", startLine: 1, endLine: 3, content: "export function login(user) {\n  return true;\n}" }]
    })) {
      events.push(event);
    }

    const contextEvent = events[0];
    expect(contextEvent?.type).toBe("context");
    expect(contextEvent?.type === "context" && contextEvent.items).toHaveLength(1);
    expect(contextEvent?.type === "context" && contextEvent.items[0]?.reason).toBe("explicitly selected");

    const requestBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as {
      messages: { role: string; content: string }[];
    };
    const userMessage = requestBody.messages.find((m) => m.role === "user");
    expect(userMessage?.content).toContain("export function login(user)");
  });
});
