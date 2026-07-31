import type { ApprovedPatch, ApplySummary } from "../shared/ipc-types.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const appDataModule = import("@fireback/cli/dist/app-data.js");
const connectionModule = import("@fireback/cli/dist/database/connection.js");
const applySessionModule = import("@fireback/cli/dist/apply/apply-session.js");

/**
 * Applies user-approved patches directly - no intermediate JSON file the way the CLI's separate
 * `patch` + `apply` commands round-trip through, since the desktop review flow goes straight from
 * approval to applying in the same session (nothing else needs to read that file back later).
 */
export async function applyApprovedPatches(
  repoPath: string,
  task: string,
  model: string,
  summary: string,
  patches: ApprovedPatch[]
): Promise<ApplySummary> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { applyPatchProposal } = await applySessionModule;

  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const result = await applyPatchProposal(db, appDataDir, {
      task,
      repoPath,
      model,
      generatedAt: new Date().toISOString(),
      summary,
      patches
    });

    return {
      sessionId: result.sessionId,
      worktreePath: result.worktreePath,
      branchName: result.branchName,
      appliedPaths: result.appliedPaths,
      skippedPaths: result.skipped.map((s) => ({ path: s.patch.path, reason: s.reason })),
      finalDiff: result.finalDiff,
      discardedEmpty: result.discardedEmpty
    };
  } finally {
    db.close();
  }
}
