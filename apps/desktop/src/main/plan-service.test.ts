import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { FirebackConfigSchema, type FirebackConfig } from "@fireback/cli/dist/config.js";
import { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import { generatePlan } from "./plan-service.js";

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

const VALID_PLAN_JSON = JSON.stringify({
  summary: "Add rate limiting to login.",
  assumptions: [],
  relevantFiles: [{ path: "src/auth.ts", reason: "login handler" }],
  steps: [{ id: "1", description: "Add limiter", files: ["src/auth.ts"], verification: ["run the login test"] }],
  risks: [],
  requiresApproval: true
});

describe("generatePlan", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-plan-appdata-"));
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

  it("returns a trimmed, IPC-friendly plan summary with file-existence annotations", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(VALID_PLAN_JSON));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const plan = await generatePlan(client, config, "Add rate limiting");

    expect(plan.summary).toBe("Add rate limiting to login.");
    expect(plan.relevantFiles).toEqual([{ path: "src/auth.ts", reason: "login handler", exists: true }]);
    expect(plan.requiresApproval).toBe(true);
    expect(plan.savedPath).toContain("plans");
    expect(plan.model).toBe("test-model");
  });
});
