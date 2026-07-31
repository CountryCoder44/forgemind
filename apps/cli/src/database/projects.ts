import type { FirebackDatabase } from "./connection.js";
import type { PermissionMode, ProjectRow } from "./types.js";

interface RawProjectRow {
  id: number;
  root_path: string;
  created_at: string;
  last_opened_at: string;
  default_model: string | null;
  permission_mode: string;
}

function toProjectRow(raw: RawProjectRow): ProjectRow {
  return {
    id: raw.id,
    rootPath: raw.root_path,
    createdAt: raw.created_at,
    lastOpenedAt: raw.last_opened_at,
    defaultModel: raw.default_model ?? undefined,
    permissionMode: raw.permission_mode as PermissionMode
  };
}

/** Inserts the project on first sight, or just bumps last_opened_at if it's already known. */
export function upsertProject(db: FirebackDatabase, rootPath: string): ProjectRow {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO projects (root_path, created_at, last_opened_at) VALUES (?, ?, ?)
     ON CONFLICT(root_path) DO UPDATE SET last_opened_at = excluded.last_opened_at`
  ).run(rootPath, now, now);
  const row = db.prepare(`SELECT * FROM projects WHERE root_path = ?`).get(rootPath) as RawProjectRow;
  return toProjectRow(row);
}

export function getProjectByRootPath(db: FirebackDatabase, rootPath: string): ProjectRow | undefined {
  const row = db.prepare(`SELECT * FROM projects WHERE root_path = ?`).get(rootPath) as RawProjectRow | undefined;
  return row ? toProjectRow(row) : undefined;
}

/** Most-recently-opened projects first - backs the desktop app's repository selector. */
export function listRecentProjects(db: FirebackDatabase, limit = 10): ProjectRow[] {
  const rows = db.prepare(`SELECT * FROM projects ORDER BY last_opened_at DESC LIMIT ?`).all(limit) as RawProjectRow[];
  return rows.map(toProjectRow);
}

/** Pass null to clear back to auto-resolution (config default / single-installed-model auto-select). */
export function setProjectDefaultModel(db: FirebackDatabase, id: number, model: string | null): void {
  db.prepare(`UPDATE projects SET default_model = ? WHERE id = ?`).run(model, id);
}

export function setProjectPermissionMode(db: FirebackDatabase, id: number, mode: PermissionMode): void {
  db.prepare(`UPDATE projects SET permission_mode = ? WHERE id = ?`).run(mode, id);
}
