import type { FirebackDatabase } from "./connection.js";
import type { FileRow } from "./types.js";

interface RawFileRow {
  id: number;
  project_id: number;
  relative_path: string;
  language: string;
  content_hash: string;
  size_bytes: number;
  modified_at: number;
  indexed_at: string;
  embedded_content_hash: string | null;
}

function toFileRow(raw: RawFileRow): FileRow {
  return {
    id: raw.id,
    projectId: raw.project_id,
    relativePath: raw.relative_path,
    language: raw.language,
    contentHash: raw.content_hash,
    sizeBytes: raw.size_bytes,
    modifiedAt: raw.modified_at,
    indexedAt: raw.indexed_at,
    embeddedContentHash: raw.embedded_content_hash ?? undefined
  };
}

export function listFileRows(db: FirebackDatabase, projectId: number): FileRow[] {
  const rows = db.prepare(`SELECT * FROM files WHERE project_id = ?`).all(projectId) as RawFileRow[];
  return rows.map(toFileRow);
}

export interface UpsertFileInput {
  projectId: number;
  relativePath: string;
  language: string;
  contentHash: string;
  sizeBytes: number;
  modifiedAt: number;
}

export function upsertFileRow(db: FirebackDatabase, input: UpsertFileInput): FileRow {
  db.prepare(
    `INSERT INTO files (project_id, relative_path, language, content_hash, size_bytes, modified_at, indexed_at)
     VALUES (@projectId, @relativePath, @language, @contentHash, @sizeBytes, @modifiedAt, @indexedAt)
     ON CONFLICT(project_id, relative_path) DO UPDATE SET
       language = excluded.language,
       content_hash = excluded.content_hash,
       size_bytes = excluded.size_bytes,
       modified_at = excluded.modified_at,
       indexed_at = excluded.indexed_at`
  ).run({ ...input, indexedAt: new Date().toISOString() });
  const row = db
    .prepare(`SELECT * FROM files WHERE project_id = ? AND relative_path = ?`)
    .get(input.projectId, input.relativePath) as RawFileRow;
  return toFileRow(row);
}

/** Updates only modified_at/indexed_at - for the "mtime changed but content hash didn't" fast path. */
export function touchFileRow(db: FirebackDatabase, fileId: number, modifiedAt: number): void {
  db.prepare(`UPDATE files SET modified_at = ?, indexed_at = ? WHERE id = ?`).run(
    modifiedAt,
    new Date().toISOString(),
    fileId
  );
}

/** Records that `fireback embed` has processed this file at its current content hash. */
export function markFileEmbedded(db: FirebackDatabase, fileId: number, contentHash: string): void {
  db.prepare(`UPDATE files SET embedded_content_hash = ? WHERE id = ?`).run(contentHash, fileId);
}

export function deleteFileRow(db: FirebackDatabase, projectId: number, relativePath: string): void {
  db.prepare(`DELETE FROM files WHERE project_id = ? AND relative_path = ?`).run(projectId, relativePath);
}

export interface IndexStats {
  totalFiles: number;
  byLanguage: Record<string, number>;
  totalSymbols: number;
  totalImports: number;
  lastIndexedAt: string | undefined;
}

export function getIndexStats(db: FirebackDatabase, projectId: number): IndexStats {
  const totalFiles = (db.prepare(`SELECT COUNT(*) AS n FROM files WHERE project_id = ?`).get(projectId) as {
    n: number;
  }).n;

  const languageRows = db
    .prepare(`SELECT language, COUNT(*) AS n FROM files WHERE project_id = ? GROUP BY language`)
    .all(projectId) as { language: string; n: number }[];
  const byLanguage: Record<string, number> = {};
  for (const row of languageRows) byLanguage[row.language] = row.n;

  const totalSymbols = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM symbols WHERE file_id IN (SELECT id FROM files WHERE project_id = ?)`)
      .get(projectId) as { n: number }
  ).n;
  const totalImports = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM imports WHERE file_id IN (SELECT id FROM files WHERE project_id = ?)`)
      .get(projectId) as { n: number }
  ).n;
  const lastIndexedAt = (
    db.prepare(`SELECT MAX(indexed_at) AS t FROM files WHERE project_id = ?`).get(projectId) as {
      t: string | null;
    }
  ).t;

  return { totalFiles, byLanguage, totalSymbols, totalImports, lastIndexedAt: lastIndexedAt ?? undefined };
}
