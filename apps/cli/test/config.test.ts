import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConfigValidationError, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-config-test-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("returns built-in defaults when no config file and no env vars are present", async () => {
    const config = await loadConfig({ cwd: tmpDir, env: {} });
    expect(config).toEqual({
      ollama: {
        baseUrl: "http://127.0.0.1:11434",
        requestTimeoutMs: 120_000
      },
      context: {
        budgetChars: 12_000,
        planBudgetChars: 24_000,
        patchBudgetChars: 24_000
      },
      commands: {
        timeoutMs: 300_000,
        maxOutputBytes: 200_000
      }
    });
  });

  it("loads values from a fireback.config.json file in cwd", async () => {
    await fs.writeFile(
      path.join(tmpDir, "fireback.config.json"),
      JSON.stringify({ ollama: { baseUrl: "http://127.0.0.1:9999", defaultModel: "qwen2.5-coder" } })
    );

    const config = await loadConfig({ cwd: tmpDir, env: {} });
    expect(config.ollama.baseUrl).toBe("http://127.0.0.1:9999");
    expect(config.ollama.defaultModel).toBe("qwen2.5-coder");
    expect(config.ollama.requestTimeoutMs).toBe(120_000);
  });

  it("lets environment variables override the config file", async () => {
    await fs.writeFile(
      path.join(tmpDir, "fireback.config.json"),
      JSON.stringify({ ollama: { baseUrl: "http://127.0.0.1:9999" } })
    );

    const config = await loadConfig({
      cwd: tmpDir,
      env: { OLLAMA_BASE_URL: "http://127.0.0.1:1234", OLLAMA_MODEL: "llama3.1", OLLAMA_TIMEOUT_MS: "5000" }
    });

    expect(config.ollama.baseUrl).toBe("http://127.0.0.1:1234");
    expect(config.ollama.defaultModel).toBe("llama3.1");
    expect(config.ollama.requestTimeoutMs).toBe(5000);
  });

  it("throws ConfigValidationError for malformed JSON", async () => {
    await fs.writeFile(path.join(tmpDir, "fireback.config.json"), "{ not valid json");
    await expect(loadConfig({ cwd: tmpDir, env: {} })).rejects.toThrow(ConfigValidationError);
  });

  it("throws ConfigValidationError when the config fails schema validation", async () => {
    await fs.writeFile(path.join(tmpDir, "fireback.config.json"), JSON.stringify({ ollama: { baseUrl: "not-a-url" } }));
    await expect(loadConfig({ cwd: tmpDir, env: {} })).rejects.toThrow(ConfigValidationError);
  });

  it("throws ConfigValidationError when an explicit --config path does not exist", async () => {
    await expect(
      loadConfig({ configPath: path.join(tmpDir, "missing.json"), env: {} })
    ).rejects.toThrow(ConfigValidationError);
  });

  it("throws ConfigValidationError when OLLAMA_TIMEOUT_MS is not a positive number", async () => {
    await expect(loadConfig({ cwd: tmpDir, env: { OLLAMA_TIMEOUT_MS: "not-a-number" } })).rejects.toThrow(
      ConfigValidationError
    );
  });
});
