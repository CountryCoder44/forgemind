import { getAppDataDir, loadState } from "./app-data.js";
import { openRepository } from "./repository/open-repository.js";
import type { RepositoryHandle } from "./repository/types.js";

/** Resolves the repository to operate on: an explicit --repo override, or the last-opened repository. */
export async function resolveCurrentRepository(repoOverride?: string): Promise<RepositoryHandle> {
  if (repoOverride) {
    return openRepository(repoOverride);
  }
  const state = await loadState(getAppDataDir());
  if (!state.lastOpenedRepoPath) {
    throw new Error('No repository is open. Run "fireback open <path>" first, or pass --repo <path>.');
  }
  return openRepository(state.lastOpenedRepoPath);
}
