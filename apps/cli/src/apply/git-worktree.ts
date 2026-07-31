import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function runGit(args: string[], cwd: string): Promise<{ stdout: string; stderr: string }> {
  try {
    return await execFileAsync("git", args, { cwd, timeout: 30_000, maxBuffer: 20 * 1024 * 1024 });
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { stderr?: string };
    throw new Error(`git ${args.join(" ")} failed: ${e.stderr?.trim() || e.message}`);
  }
}

export async function getCurrentCommit(repoPath: string): Promise<string> {
  const { stdout } = await runGit(["rev-parse", "HEAD"], repoPath);
  return stdout.trim();
}

export async function isWorkingTreeClean(repoPath: string): Promise<boolean> {
  const { stdout } = await runGit(["status", "--porcelain"], repoPath);
  return stdout.trim().length === 0;
}

/** Creates a new branch at `baseCommit` checked out into a brand-new working directory at `worktreePath`. */
export async function createWorktree(
  repoPath: string,
  worktreePath: string,
  branchName: string,
  baseCommit: string
): Promise<void> {
  await runGit(["worktree", "add", worktreePath, "-b", branchName, baseCommit], repoPath);
}

/** Removes a worktree's directory and its git metadata. Run from the *main* repo, not the worktree itself. */
export async function removeWorktree(repoPath: string, worktreePath: string): Promise<void> {
  await runGit(["worktree", "remove", "--force", worktreePath], repoPath);
}

/** Deletes a branch. Branches live in the main repo's refs even when created via a worktree. */
export async function deleteBranch(repoPath: string, branchName: string): Promise<void> {
  await runGit(["branch", "-D", branchName], repoPath);
}

/** Stages and commits everything in the worktree. Returns undefined (no-op) if there's nothing to commit. */
export async function commitAll(worktreePath: string, message: string): Promise<string | undefined> {
  if (await isWorkingTreeClean(worktreePath)) {
    return undefined;
  }
  await runGit(["add", "-A"], worktreePath);
  await runGit(["commit", "-m", message], worktreePath);
  const { stdout } = await runGit(["rev-parse", "HEAD"], worktreePath);
  return stdout.trim();
}

export async function diffCommits(worktreePath: string, fromCommit: string, toCommit: string): Promise<string> {
  const { stdout } = await runGit(["diff", fromCommit, toCommit], worktreePath);
  return stdout;
}
