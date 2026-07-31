import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAuditEntries } from "../../src/audit-log.js";
import { runVerificationCliCommand } from "../../src/commands/verify.js";
import { FirebackConfigSchema } from "../../src/config.js";
import { NoScriptConfiguredError } from "../../src/sandbox/errors.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("runVerificationCliCommand", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    repo = await createFixtureRepo({
      "package.json": JSON.stringify({ scripts: { test: "node -e \"console.log('ok'); process.exit(0)\"" } })
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-verify-command-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(async () => {
    consoleLogSpy.mockRestore();
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("prompts for approval, runs the command, and records a command-execution audit entry", async () => {
    const controller = new AbortController();
    await runVerificationCliCommand(
      FirebackConfigSchema.parse({}),
      { kind: "test", repoOverride: repo.dir },
      async () => "y",
      controller.signal
    );

    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ type: "command-execution", command: "npm run test", exitCode: 0 });
  });

  it("does not run the command or record anything when the user declines", async () => {
    const controller = new AbortController();
    const promptFn = vi.fn().mockResolvedValue("n");

    await runVerificationCliCommand(
      FirebackConfigSchema.parse({}),
      { kind: "test", repoOverride: repo.dir },
      promptFn,
      controller.signal
    );

    expect(promptFn).toHaveBeenCalledOnce();
    expect(await readAuditEntries(appDataDir)).toEqual([]);
  });

  it("throws NoScriptConfiguredError before ever prompting when no script is configured", async () => {
    const noScriptRepo = await createFixtureRepo({ "package.json": JSON.stringify({ scripts: {} }) });
    const controller = new AbortController();
    const promptFn = vi.fn().mockResolvedValue("y");

    try {
      await expect(
        runVerificationCliCommand(
          FirebackConfigSchema.parse({}),
          { kind: "lint", repoOverride: noScriptRepo.dir },
          promptFn,
          controller.signal
        )
      ).rejects.toThrow(NoScriptConfiguredError);
      expect(promptFn).not.toHaveBeenCalled();
    } finally {
      await noScriptRepo.cleanup();
    }
  });
});
