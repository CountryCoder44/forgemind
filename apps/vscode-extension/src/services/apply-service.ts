export interface ApprovedPatchInput {
  path: string;
  originalExcerpt: string;
  replacementExcerpt: string;
  explanation: string;
  confidence: "high" | "medium" | "low";
  diff: string;
}

export interface ApplyOutcome {
  sessionId: number;
  worktreePath: string;
  branchName: string;
  appliedPaths: string[];
  skippedPaths: { path: string; reason?: string }[];
  finalDiff?: string;
  discardedEmpty: boolean;
}

const appDataModule = import("@fireback/cli/dist/app-data.js");
const connectionModule = import("@fireback/cli/dist/database/connection.js");
const applySessionModule = import("@fireback/cli/dist/apply/apply-session.js");

/** Applies user-approved patches into a fresh, isolated Git worktree - the same function `fireback apply` calls. */
export async function applyApprovedPatches(
  repoPath: string,
  task: string,
  model: string,
  summary: string,
  patches: ApprovedPatchInput[]
): Promise<ApplyOutcome> {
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
