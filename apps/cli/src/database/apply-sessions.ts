import type { FirebackDatabase } from "./connection.js";

export type ApplySessionStatus = "open" | "discarded";

export interface ApplySessionRow {
  id: number;
  projectId: number;
  repoPath: string;
  worktreePath: string;
  branchName: string;
  baseCommit: string;
  commitSha: string;
  filesChanged: number;
  status: ApplySessionStatus;
  createdAt: string;
}

export interface InsertApplySessionInput {
  projectId: number;
  repoPath: string;
  worktreePath: string;
  branchName: string;
  baseCommit: string;
  commitSha: string;
  filesChanged: number;
}

interface RawApplySessionRow {
  id: number;
  project_id: number;
  repo_path: string;
  worktree_path: string;
  branch_name: string;
  base_commit: string;
  commit_sha: string;
  files_changed: number;
  status: string;
  created_at: string;
}

function toApplySessionRow(raw: RawApplySessionRow): ApplySessionRow {
  return {
    id: raw.id,
    projectId: raw.project_id,
    repoPath: raw.repo_path,
    worktreePath: raw.worktree_path,
    branchName: raw.branch_name,
    baseCommit: raw.base_commit,
    commitSha: raw.commit_sha,
    filesChanged: raw.files_changed,
    status: raw.status as ApplySessionStatus,
    createdAt: raw.created_at
  };
}

export function insertApplySession(db: FirebackDatabase, input: InsertApplySessionInput): number {
  const result = db
    .prepare(
      `INSERT INTO apply_sessions
         (project_id, repo_path, worktree_path, branch_name, base_commit, commit_sha, files_changed, status, created_at)
       VALUES (@projectId, @repoPath, @worktreePath, @branchName, @baseCommit, @commitSha, @filesChanged, 'open', @createdAt)`
    )
    .run({ ...input, createdAt: new Date().toISOString() });
  return Number(result.lastInsertRowid);
}

export function getApplySession(db: FirebackDatabase, id: number): ApplySessionRow | undefined {
  const row = db.prepare(`SELECT * FROM apply_sessions WHERE id = ?`).get(id) as RawApplySessionRow | undefined;
  return row ? toApplySessionRow(row) : undefined;
}

export function listOpenApplySessions(db: FirebackDatabase, projectId: number): ApplySessionRow[] {
  const rows = db
    .prepare(`SELECT * FROM apply_sessions WHERE project_id = ? AND status = 'open' ORDER BY created_at DESC`)
    .all(projectId) as RawApplySessionRow[];
  return rows.map(toApplySessionRow);
}

export function markSessionDiscarded(db: FirebackDatabase, id: number): void {
  db.prepare(`UPDATE apply_sessions SET status = 'discarded' WHERE id = ?`).run(id);
}

/** Called after a repair loop commits further changes to an already-open session's worktree. */
export function recordSessionRepair(db: FirebackDatabase, id: number, latestCommitSha: string, additionalFilesChanged: number): void {
  db.prepare(`UPDATE apply_sessions SET commit_sha = ?, files_changed = files_changed + ? WHERE id = ?`).run(
    latestCommitSha,
    additionalFilesChanged,
    id
  );
}
