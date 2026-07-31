import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function isGitRepository(rootPath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: rootPath,
      timeout: 5000
    });
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}
