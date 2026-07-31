import { getAppDataDir } from "../app-data.js";
import { appendAuditEntry } from "../audit-log.js";
import type { FirebackConfig } from "../config.js";
import { resolveCurrentRepository } from "../current-repository.js";
import { printCommandResult } from "./verify.js";
import { getGitDiff, getGitStatus } from "../sandbox/index.js";
import type { CommandResult } from "../sandbox/types.js";

async function recordAndPrint(repoPath: string, result: CommandResult): Promise<void> {
  printCommandResult(result);
  await appendAuditEntry(getAppDataDir(), {
    type: "command-execution",
    timestamp: new Date().toISOString(),
    repoPath,
    command: result.command,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    truncated: result.truncatedStdout || result.truncatedStderr,
    durationMs: result.durationMs
  });
}

export async function runGitStatusCommand(config: FirebackConfig, repoOverride: string | undefined): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const result = await getGitStatus(handle.rootPath, {
    timeoutMs: config.commands.timeoutMs,
    maxOutputBytes: config.commands.maxOutputBytes
  });
  await recordAndPrint(handle.rootPath, result);
}

export async function runGitDiffCommand(config: FirebackConfig, repoOverride: string | undefined): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const result = await getGitDiff(handle.rootPath, {
    timeoutMs: config.commands.timeoutMs,
    maxOutputBytes: config.commands.maxOutputBytes
  });
  await recordAndPrint(handle.rootPath, result);
}
