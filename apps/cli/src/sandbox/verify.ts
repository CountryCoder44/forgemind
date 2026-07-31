import type { RepositoryHandle } from "../repository/types.js";
import { NoScriptConfiguredError } from "./errors.js";
import { resolveNpmRunInvocation } from "./npm-invocation.js";
import { resolveScriptName, type VerificationKind } from "./package-scripts.js";
import { runAllowlistedCommand } from "./run-command.js";
import type { CommandResult, RunCommandOptions } from "./types.js";

export async function runVerificationCommand(
  handle: RepositoryHandle,
  kind: VerificationKind,
  options: RunCommandOptions = {}
): Promise<CommandResult> {
  const scriptName = await resolveScriptName(handle, kind);
  if (!scriptName) {
    throw new NoScriptConfiguredError(kind);
  }
  const { executable, args } = resolveNpmRunInvocation(scriptName);
  return runAllowlistedCommand(executable, args, handle.rootPath, `npm run ${scriptName}`, options);
}
