import { getAppDataDir } from "../app-data.js";
import { appendAuditEntry } from "../audit-log.js";
import type { FirebackConfig } from "../config.js";
import { resolveCurrentRepository } from "../current-repository.js";
import type { ApprovalPrompt } from "../patching/approval.js";
import { CommandCancelledError, NoScriptConfiguredError, resolveScriptName, runVerificationCommand } from "../sandbox/index.js";
import type { CommandResult } from "../sandbox/types.js";
import type { VerificationKind } from "../sandbox/package-scripts.js";

export interface VerificationCommandInput {
  kind: VerificationKind;
  repoOverride?: string;
}

export function printCommandResult(result: CommandResult): void {
  const status = result.timedOut ? "TIMED OUT" : result.exitCode === 0 ? "PASSED" : "FAILED";
  console.log(`\n${status} (exit code ${result.exitCode ?? "null"}, ${result.durationMs}ms)`);
  if (result.stdout.trim().length > 0) {
    console.log("\n--- stdout ---");
    console.log(result.stdout.trim());
    if (result.truncatedStdout) console.log("(stdout truncated)");
  }
  if (result.stderr.trim().length > 0) {
    console.log("\n--- stderr ---");
    console.log(result.stderr.trim());
    if (result.truncatedStderr) console.log("(stderr truncated)");
  }
}

export async function runVerificationCliCommand(
  config: FirebackConfig,
  input: VerificationCommandInput,
  prompt: ApprovalPrompt,
  signal: AbortSignal
): Promise<void> {
  const handle = await resolveCurrentRepository(input.repoOverride);
  const scriptName = await resolveScriptName(handle, input.kind);
  if (!scriptName) {
    throw new NoScriptConfiguredError(input.kind);
  }

  const answer = (
    await prompt(`About to run "npm run ${scriptName}" in ${handle.rootPath}. Continue? [y/n]: `)
  )
    .trim()
    .toLowerCase();
  if (answer !== "y" && answer !== "yes") {
    console.log("Aborted; nothing was run.");
    return;
  }

  console.log(`Running npm run ${scriptName} ...`);
  const appDataDir = getAppDataDir();

  let result: CommandResult;
  try {
    result = await runVerificationCommand(handle, input.kind, {
      timeoutMs: config.commands.timeoutMs,
      maxOutputBytes: config.commands.maxOutputBytes,
      signal
    });
  } catch (err) {
    if (err instanceof CommandCancelledError) {
      console.log(`\n${err.message}`);
      return;
    }
    throw err;
  }

  printCommandResult(result);

  await appendAuditEntry(appDataDir, {
    type: "command-execution",
    timestamp: new Date().toISOString(),
    repoPath: handle.rootPath,
    command: result.command,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    truncated: result.truncatedStdout || result.truncatedStderr,
    durationMs: result.durationMs
  });
}
