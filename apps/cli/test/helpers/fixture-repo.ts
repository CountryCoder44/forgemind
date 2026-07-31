import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface FixtureRepo {
  dir: string;
  cleanup: () => Promise<void>;
}

/** Creates a temp directory, writes the given relative-path -> content files, and `git init`s it. */
export async function createFixtureRepo(files: Record<string, string>): Promise<FixtureRepo> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-fixture-"));

  for (const [relativePath, content] of Object.entries(files)) {
    const absolutePath = path.join(dir, relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, content, "utf8");
  }

  await execFileAsync("git", ["init"], { cwd: dir });

  return {
    dir,
    cleanup: async () => {
      await fs.rm(dir, { recursive: true, force: true });
    }
  };
}

/** Same as createFixtureRepo, but with an initial commit - needed by anything that resolves HEAD (e.g. worktrees). */
export async function createCommittedFixtureRepo(files: Record<string, string>): Promise<FixtureRepo> {
  const repo = await createFixtureRepo(files);
  await execFileAsync("git", ["config", "user.email", "fireback-test@example.com"], { cwd: repo.dir });
  await execFileAsync("git", ["config", "user.name", "Fireback Test"], { cwd: repo.dir });
  // Without this, a host with core.autocrlf=true (common on Windows) rewrites line endings on
  // checkout, so a worktree's content silently differs (CRLF) from what the fixture wrote (LF).
  await execFileAsync("git", ["config", "core.autocrlf", "false"], { cwd: repo.dir });
  await execFileAsync("git", ["add", "-A"], { cwd: repo.dir });
  await execFileAsync("git", ["commit", "-m", "initial"], { cwd: repo.dir });
  return repo;
}

/** True if this OS/user can actually create symlinks (often requires elevated privilege on Windows). */
export async function symlinksAreSupported(): Promise<boolean> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-symlink-check-"));
  try {
    const target = path.join(dir, "target.txt");
    const link = path.join(dir, "link.txt");
    await fs.writeFile(target, "x", "utf8");
    await fs.symlink(target, link);
    return true;
  } catch {
    return false;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
