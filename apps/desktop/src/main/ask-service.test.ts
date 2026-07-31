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
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-ask-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("trims context events and streams tokens through to a done event", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse("Hello from the model."));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    // streamAsk calls runAskStream({ prompt }) without a repoOverride, so it resolves against the
    // last-opened repo - use the same "open it first" step the real IPC flow performs.
    const { openRepositoryAndRemember } = await import("./repository-service.js");
    await openRepositoryAndRemember(repo.dir);

    const events = [];

    for await (const event of streamAsk(client, config, "what does this repo do?")) {
      events.push(event);
    }

    expect(events[0]?.type).toBe("context");
    if (events[0]?.type === "context") {
      for (const item of events[0].items) {
        expect(Object.keys(item).sort()).toEqual(["endLine", "path", "reason", "startLine"]);
      }
    }
    const tokens = events.filter((e) => e.type === "token").map((e) => (e.type === "token" ? e.content : "")).join("");
    expect(tokens).toBe("Hello from the model.");
    expect(events.at(-1)?.type).toBe("done");
  });
});
