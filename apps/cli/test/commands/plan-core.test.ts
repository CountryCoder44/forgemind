import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runPlanCore } from "../../src/commands/plan-core.js";
import { FirebackConfigSchema, type FirebackConfig } from "../../src/config.js";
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

const VALID_PLAN_JSON = JSON.stringify({
  summary: "Add rate limiting to login.",
  assumptions: ["Redis is available"],
  relevantFiles: [{ path: "src/auth.ts", reason: "login handler" }, { path: "src/new-limiter.ts", reason: "new file" }],
  steps: [{ id: "1", description: "Add limiter", files: ["src/auth.ts"], verification: ["run the login test"] }],
  risks: ["Could lock out legitimate users"],
  requiresApproval: true
});

describe("runPlanCore", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-plan-core-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("annotates file existence, saves the plan, and logs one audit entry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(VALID_PLAN_JSON));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const result = await runPlanCore(client, config, { task: "Add rate limiting", repoOverride: repo.dir });

    expect(result.plan.relevantFiles).toEqual([
      { path: "src/auth.ts", reason: "login handler", exists: true },
      { path: "src/new-limiter.ts", reason: "new file", exists: false }
    ]);
    expect(result.model).toBe("test-model");
    expect(result.savedPath).toContain("plans");

    const saved = await fs.readFile(result.savedPath, "utf8");
    expect(saved).toBe(result.markdown);

    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("model-interaction");
  });
});
