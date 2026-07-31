import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";

export const FirebackConfigSchema = z.object({
  ollama: z
    .object({
      baseUrl: z.string().url().default("http://127.0.0.1:11434"),
      defaultModel: z.string().min(1).optional(),
      /** Model used for `fireback embed` and semantic search inside `ask`, e.g. "nomic-embed-text". */
      embeddingModel: z.string().min(1).optional(),
      requestTimeoutMs: z.number().int().positive().default(120_000)
    })
    .default({}),
  context: z
    .object({
      /** Approximate character budget for repository context assembled into a single `ask` prompt. */
      budgetChars: z.number().int().positive().default(12_000),
      /** Larger budget for `plan`, which typically needs to reason over more of the codebase. */
      planBudgetChars: z.number().int().positive().default(24_000),
      /** Budget for `patch`, similar in scope to planning. */
      patchBudgetChars: z.number().int().positive().default(24_000)
    })
    .default({}),
  commands: z
    .object({
      /** Hard timeout for test/lint/typecheck/build/git-status/git-diff. */
      timeoutMs: z.number().int().positive().default(300_000),
      /** Per-stream (stdout/stderr) output cap in characters before truncating. */
      maxOutputBytes: z.number().int().positive().default(200_000)
    })
    .default({})
});

export type FirebackConfig = z.infer<typeof FirebackConfigSchema>;

export interface LoadConfigOptions {
  /** Explicit config file path, e.g. from a --config CLI flag. Takes precedence over everything else. */
  configPath?: string;
  /** Directory to look for ./fireback.config.json in when configPath is not given. Defaults to cwd. */
  cwd?: string;
  /** Environment variables to read overrides from. Defaults to process.env. */
  env?: NodeJS.ProcessEnv;
}

export class ConfigValidationError extends Error {
  constructor(
    public readonly filePath: string,
    cause: unknown
  ) {
    super(`Invalid Fireback config at ${filePath}: ${cause instanceof Error ? cause.message : String(cause)}`);
    this.name = "ConfigValidationError";
  }
}

async function readConfigFile(filePath: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw err;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new ConfigValidationError(filePath, err);
  }
}

/**
 * Resolves config in this order: explicit configPath > FIREBACK_CONFIG env var >
 * ./fireback.config.json in cwd (silently absent) > built-in defaults.
 * Env vars OLLAMA_BASE_URL / OLLAMA_MODEL / OLLAMA_TIMEOUT_MS override whatever the file set.
 */
export async function loadConfig(options: LoadConfigOptions = {}): Promise<FirebackConfig> {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const explicitPath = options.configPath ?? env.FIREBACK_CONFIG;
  const filePath = explicitPath ?? path.join(cwd, "fireback.config.json");

  const rawFileContents = await readConfigFile(filePath);
  if (rawFileContents === undefined && explicitPath) {
    throw new ConfigValidationError(filePath, new Error("Config file not found."));
  }

  let parsed: FirebackConfig;
  try {
    parsed = FirebackConfigSchema.parse(rawFileContents ?? {});
  } catch (err) {
    throw new ConfigValidationError(filePath, err);
  }

  if (env.OLLAMA_BASE_URL) {
    parsed.ollama.baseUrl = env.OLLAMA_BASE_URL;
  }
  if (env.OLLAMA_MODEL) {
    parsed.ollama.defaultModel = env.OLLAMA_MODEL;
  }
  if (env.OLLAMA_TIMEOUT_MS) {
    const timeout = Number(env.OLLAMA_TIMEOUT_MS);
    if (!Number.isFinite(timeout) || timeout <= 0) {
      throw new ConfigValidationError(
        filePath,
        new Error(`OLLAMA_TIMEOUT_MS must be a positive number, got "${env.OLLAMA_TIMEOUT_MS}"`)
      );
    }
    parsed.ollama.requestTimeoutMs = timeout;
  }

  return parsed;
}
