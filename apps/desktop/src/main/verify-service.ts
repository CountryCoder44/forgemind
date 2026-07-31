import type { VerificationKind, VerificationOutcome } from "../shared/ipc-types.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const appDataModule = import("@fireback/cli/dist/app-data.js");
const auditLogModule = import("@fireback/cli/dist/audit-log.js");
const configModule = import("@fireback/cli/dist/config.js");
const currentRepositoryModule = import("@fireback/cli/dist/current-repository.js");
const sandboxModule = import("@fireback/cli/dist/sandbox/index.js");

/**
 * Runs a verification script (test/lint/typecheck/build) against the currently-open repository and
 * logs it to the audit trail - the same underlying runVerificationCommand the CLI's `fireback test`
 * etc. use, minus the interactive confirmation prompt (the desktop UI's equivalent "confirmation" is
 * the user clicking the button in the first place).
 */
export async function runVerification(kind: VerificationKind): Promise<VerificationOutcome> {
  const { resolveCurrentRepository } = await currentRepositoryModule;
  const { loadConfig } = await configModule;
  const { runVerificationCommand, NoScriptConfiguredError } = await sandboxModule;
  const { getAppDataDir } = await appDataModule;
  const { appendAuditEntry } = await auditLogModule;

  const handle = await resolveCurrentRepository();
  const config = await loadConfig();

  let result;
  try {
    result = await runVerificationCommand(handle, kind, {
      timeoutMs: config.commands.timeoutMs,
      maxOutputBytes: config.commands.maxOutputBytes
    });
  } catch (err) {
    if (err instanceof NoScriptConfiguredError) {
      return { ranAt: false, reason: err.message };
    }
    throw err;
  }

  await appendAuditEntry(getAppDataDir(), {
    type: "command-execution",
    timestamp: new Date().toISOString(),
    repoPath: handle.rootPath,
    command: result.command,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    truncated: result.truncatedStdout || result.truncatedStderr,
    durationMs: result.durationMs
  });

  return {
    ranAt: true,
    command: result.command,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    stdout: result.stdout,
    stderr: result.stderr,
    truncatedStdout: result.truncatedStdout,
    truncatedStderr: result.truncatedStderr,
    durationMs: result.durationMs
  };
}
