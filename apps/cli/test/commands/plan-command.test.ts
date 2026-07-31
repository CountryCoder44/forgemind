import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runPlanCommand } from "../../src/commands/plan.js";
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

const VALID_PLAN_JSON = JSON.stringify({
  summary: "Add rate limiting to login.",
  assumptions: [],
  relevantFiles: [{ path: "src/auth.ts", reason: "login handler" }],
  steps: [{ id: "1", description: "Add limiter", files: ["src/auth.ts"], verification: ["run the login test"] }],
  risks: [],
  requiresApproval: false
});

describe("runPlanCommand (end-to-end with a fixture repo)", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let config: FirebackConfig;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-plan-command-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    config = FirebackConfigSchema.parse({ ollama: { defaultModel: "test-model" } });
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(async () => {
    logSpy.mockRestore();
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("prints the context used and the plan, and saves a Markdown file", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(VALID_PLAN_JSON));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await runPlanCommand(client, config, { task: "Add rate limiting", repoOverride: repo.dir });

    expect(logSpy.mock.calls.some((call) => String(call[0]).includes("Context used"))).toBe(true);
    expect(logSpy.mock.calls.some((call) => String(call[0]).includes("Add rate limiting to login."))).toBe(true);
    expect(logSpy.mock.calls.some((call) => String(call[0]).includes("Plan saved to:"))).toBe(true);

    const plansDir = path.join(appDataDir, "plans");
    const savedFiles = await fs.readdir(plansDir);
    expect(savedFiles).toHaveLength(1);
  });

  it("also writes the plan to --out when given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeChatStreamResponse(VALID_PLAN_JSON));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });
    const outPath = path.join(appDataDir, "custom-plan.md");

    await runPlanCommand(client, config, { task: "Add rate limiting", repoOverride: repo.dir, outPath });

    const written = await fs.readFile(outPath, "utf8");
    expect(written).toContain("Add rate limiting to login.");
  });
});
