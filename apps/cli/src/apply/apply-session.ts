import path from "node:path";
import {
  getApplySession,
  insertApplySession,
  markSessionDiscarded,
  upsertProject,
  type ApplySessionRow,
  type FirebackDatabase
} from "../database/index.js";
import type { PatchValidationResult } from "../patching/validate-patch.js";
import { openRepository } from "../repository/open-repository.js";
import { slugify, timestampForFilename } from "../slug.js";
import { applyValidatedPatchesToWorktree } from "./apply-to-worktree.js";
import { ApplySessionNotFoundError, TooManyChangedFilesError, WorkingTreeDirtyError } from "./errors.js";
import {
  commitAll,
  createWorktree,
  deleteBranch,
  diffCommits,
  getCurrentCommit,
  isWorkingTreeClean,
  removeWorktree
} from "./git-worktree.js";
import type { SavedPatchProposalFile } from "./saved-proposal-schema.js";

export interface ApplyOptions {
  maxChangedFiles?: number;
  allowDirty?: boolean;
}

export interface ApplyResult {
  /** -1 when discardedEmpty is true (no session was persisted). */
  sessionId: number;
  worktreePath: string;
  branchName: string;
  appliedPaths: string[];
  skipped: PatchValidationResult[];
  parseWarnings: { path: string }[];
  commitSha?: string;
  finalDiff?: string;
  /** True if every patch turned out invalid at apply-time re-validation; the worktree was cleaned up automatically. */
  discardedEmpty: boolean;
}

const DEFAULT_MAX_CHANGED_FILES = 20;

export async function applyPatchProposal(
  db: FirebackDatabase,
  appDataDir: string,
  proposal: SavedPatchProposalFile,
  options: ApplyOptions = {}
): Promise<ApplyResult> {
  const maxChangedFiles = options.maxChangedFiles ?? DEFAULT_MAX_CHANGED_FILES;

  const distinctPaths = new Set(proposal.patches.map((p) => p.path));
  if (distinctPaths.size > maxChangedFiles) {
    throw new TooManyChangedFilesError(distinctPaths.size, maxChangedFiles);
  }

  const handle = await openRepository(proposal.repoPath);

  if (!options.allowDirty && !(await isWorkingTreeClean(handle.rootPath))) {
    throw new WorkingTreeDirtyError(handle.rootPath);
  }

  const baseCommit = await getCurrentCommit(handle.rootPath);
  const project = upsertProject(db, handle.rootPath);

  const timestamp = timestampForFilename(new Date());
  const worktreePath = path.join(appDataDir, "worktrees", `${timestamp}-${slugify(proposal.task, 30, "apply")}`);
  const branchName = `fireback/apply-${timestamp}`;

  await createWorktree(handle.rootPath, worktreePath, branchName, baseCommit);

  try {
    const worktreeHandle = await openRepository(worktreePath);

    const { appliedPaths, skipped, parseWarnings } = await applyValidatedPatchesToWorktree(
      worktreeHandle,
      proposal.patches
    );

    if (appliedPaths.length === 0) {
      await removeWorktree(handle.rootPath, worktreePath);
      await deleteBranch(handle.rootPath, branchName);
      return {
        sessionId: -1,
        worktreePath,
        branchName,
        appliedPaths: [],
        skipped,
        parseWarnings: [],
        discardedEmpty: true
      };
    }

    const commitMessage = [
      `Fireback: ${proposal.summary}`,
      "",
      `Task: ${proposal.task}`,
      "",
      "Applied via Fireback patch review after re-validation; not pushed anywhere."
    ].join("\n");
    const commitSha = await commitAll(worktreePath, commitMessage);
    const finalDiff = commitSha ? await diffCommits(worktreePath, baseCommit, commitSha) : undefined;

    let sessionId = -1;
    if (commitSha) {
      sessionId = insertApplySession(db, {
        projectId: project.id,
        repoPath: handle.rootPath,
        worktreePath,
        branchName,
        baseCommit,
        commitSha,
        filesChanged: appliedPaths.length
      });
    }

    return { sessionId, worktreePath, branchName, appliedPaths, skipped, parseWarnings, commitSha, finalDiff, discardedEmpty: false };
  } catch (err) {
    // Best-effort cleanup so a mid-process failure doesn't leave an orphaned worktree/branch behind.
    await removeWorktree(handle.rootPath, worktreePath).catch(() => {});
    await deleteBranch(handle.rootPath, branchName).catch(() => {});
    throw err;
  }
}

/** Rolls back an apply session: removes its worktree and deletes its branch. Idempotent if already discarded. */
export async function discardApplySession(db: FirebackDatabase, sessionId: number): Promise<ApplySessionRow> {
  const session = getApplySession(db, sessionId);
  if (!session) {
    throw new ApplySessionNotFoundError(sessionId);
  }
  if (session.status === "discarded") {
    return session;
  }

  await removeWorktree(session.repoPath, session.worktreePath);
  await deleteBranch(session.repoPath, session.branchName);
  markSessionDiscarded(db, sessionId);

  return { ...session, status: "discarded" };
}
