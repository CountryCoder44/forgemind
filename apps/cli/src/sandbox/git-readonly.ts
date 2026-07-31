import { runAllowlistedCommand } from "./run-command.js";
import type { CommandResult, RunCommandOptions } from "./types.js";

export async function getGitStatus(repoPath: string, options: RunCommandOptions = {}): Promise<CommandResult> {
  return runAllowlistedCommand("git", ["status"], repoPath, "git status", options);
}

export async function getGitDiff(repoPath: string, options: RunCommandOptions = {}): Promise<CommandResult> {
  return runAllowlistedCommand("git", ["diff"], repoPath, "git diff", options);
}
