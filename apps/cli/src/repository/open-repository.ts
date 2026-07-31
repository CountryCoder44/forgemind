import { promises as fs } from "node:fs";
import path from "node:path";
import { NotAGitRepositoryError, RepositoryNotFoundError } from "./errors.js";
import { isGitRepository } from "./git.js";
import { loadIgnoreMatcher } from "./ignore.js";
import type { RepositoryHandle } from "./types.js";

export async function openRepository(inputPath: string): Promise<RepositoryHandle> {
  const rootPath = path.resolve(inputPath);

  const stat = await fs.stat(rootPath).catch(() => undefined);
  if (!stat || !stat.isDirectory()) {
    throw new RepositoryNotFoundError(rootPath);
  }

  if (!(await isGitRepository(rootPath))) {
    throw new NotAGitRepositoryError(rootPath);
  }

  const realRootPath = await fs.realpath(rootPath);
  const ignoreMatcher = await loadIgnoreMatcher(rootPath);

  return { rootPath, realRootPath, ignoreMatcher };
}
