import type { FirebackDatabase } from "./connection.js";
import type { EmbeddingWithPath } from "./types.js";

export interface EmbeddingInput {
  chunkStartLine: number;
  chunkEndLine: number;
  chunkKind: string;
  chunkLabel: string;
  contentHash: string;
  model: string;
  vector: number[];
}

function vectorToBuffer(vector: number[]): Buffer {
  const floats = Float32Array.from(vector);
  return Buffer.from(floats.buffer, floats.byteOffset, floats.byteLength);
}

function bufferToVector(buffer: Buffer): Float32Array {
  return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / Float32Array.BYTES_PER_ELEMENT);
}

export function replaceEmbeddingsForFile(db: FirebackDatabase, fileId: number, embeddings: EmbeddingInput[]): void {
  const deleteExisting = db.prepare(`DELETE FROM embeddings WHERE file_id = ?`);
  const insert = db.prepare(
    `INSERT INTO embeddings (file_id, chunk_start_line, chunk_end_line, chunk_kind, chunk_label, content_hash, model, vector)
     VALUES (@fileId, @chunkStartLine, @chunkEndLine, @chunkKind, @chunkLabel, @contentHash, @model, @vector)`
  );
  const run = db.transaction((rows: EmbeddingInput[]) => {
    deleteExisting.run(fileId);
    for (const row of rows) {
      insert.run({ ...row, fileId, vector: vectorToBuffer(row.vector) });
    }
  });
  run(embeddings);
}

/** All embeddings for a project's files, for the given model only (stale vectors from a prior model are ignored). */
export function listEmbeddingsForProject(
  db: FirebackDatabase,
  projectId: number,
  model: string
): EmbeddingWithPath[] {
  const rows = db
    .prepare(
      `SELECT e.*, f.relative_path AS relative_path
       FROM embeddings e
       JOIN files f ON f.id = e.file_id
       WHERE f.project_id = ? AND e.model = ?`
    )
    .all(projectId, model) as {
    id: number;
    file_id: number;
    chunk_start_line: number;
    chunk_end_line: number;
    chunk_kind: string;
    chunk_label: string;
    content_hash: string;
    model: string;
    vector: Buffer;
    relative_path: string;
  }[];

  return rows.map((row) => ({
    id: row.id,
    fileId: row.file_id,
    chunkStartLine: row.chunk_start_line,
    chunkEndLine: row.chunk_end_line,
    chunkKind: row.chunk_kind,
    chunkLabel: row.chunk_label,
    contentHash: row.content_hash,
    model: row.model,
    vector: bufferToVector(row.vector),
    relativePath: row.relative_path
  }));
}

export function countEmbeddingsForProject(db: FirebackDatabase, projectId: number): number {
  return (
    db
      .prepare(`SELECT COUNT(*) AS n FROM embeddings WHERE file_id IN (SELECT id FROM files WHERE project_id = ?)`)
      .get(projectId) as { n: number }
  ).n;
}
