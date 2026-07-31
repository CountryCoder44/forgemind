import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { FirebackConfigSchema, type FirebackConfig } from "@fireback/cli/dist/config.js";
import { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import { streamAsk } from "./ask-service.js";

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

describe("streamAsk", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/index.ts": "export const a = 1;\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-vscode-ask-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("streams hybrid-retrieved context and tokens through to a done event", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse("Hello from the model."));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const events = [];
    for await (const event of streamAsk(client, config, "what does this repo do?", repo.dir)) {
      events.push(event);
    }

    expect(events[0]?.type).toBe("context");
    const tokens = events.filter((e) => e.type === "token").map((e) => (e.type === "token" ? e.content : "")).join("");
    expect(tokens).toBe("Hello from the model.");
    expect(events.at(-1)?.type).toBe("done");
  });

  it("uses explicitContext verbatim, skipping hybrid retrieval, when provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse("Explanation."));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const events = [];
    for await (const event of streamAsk(client, config, "explain this", repo.dir, [
      { path: "src/index.ts", startLine: 1, endLine: 1, content: "export const a = 1;" }
    ])) {
      events.push(event);
    }

    expect(events[0]?.type).toBe("context");
    if (events[0]?.type === "context") {
      expect(events[0].items).toHaveLength(1);
      expect(events[0].items[0]?.reason).toBe("explicitly selected");
    }
  });
});
