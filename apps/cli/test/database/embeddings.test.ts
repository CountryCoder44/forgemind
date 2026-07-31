import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { countEmbeddingsForProject, listEmbeddingsForProject, replaceEmbeddingsForFile } from "../../src/database/embeddings.js";
import { upsertFileRow } from "../../src/database/files.js";
import { upsertProject } from "../../src/database/projects.js";

describe("embeddings table", () => {
  let tmpDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-embeddings-test-"));
    db = await openDatabase(tmpDir);
  });

  afterEach(async () => {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("round-trips a vector through the BLOB column without precision loss", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/auth.ts",
      language: "typescript",
      contentHash: "hash",
      sizeBytes: 10,
      modifiedAt: 1000
    });

    const vector = [0.1, -0.25, 3.5, 0, 1.2345678];
    replaceEmbeddingsForFile(db, file.id, [
      {
        chunkStartLine: 1,
        chunkEndLine: 3,
        chunkKind: "symbol",
        chunkLabel: "function login",
        contentHash: "chunkhash",
        model: "nomic-embed-text",
        vector
      }
    ]);

    const rows = listEmbeddingsForProject(db, project.id, "nomic-embed-text");
    expect(rows).toHaveLength(1);
    expect(Array.from(rows[0]!.vector)).toEqual(
      vector.map((v) => Math.fround(v)) // stored as float32, so compare at float32 precision
    );
    expect(rows[0]!.relativePath).toBe("src/auth.ts");
    expect(rows[0]!.chunkLabel).toBe("function login");
  });

  it("only returns embeddings for the requested model, ignoring vectors from a different one", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/auth.ts",
      language: "typescript",
      contentHash: "hash",
      sizeBytes: 10,
      modifiedAt: 1000
    });
    replaceEmbeddingsForFile(db, file.id, [
      { chunkStartLine: 1, chunkEndLine: 1, chunkKind: "whole_file", chunkLabel: "", contentHash: "a", model: "model-a", vector: [1, 0] }
    ]);

    expect(listEmbeddingsForProject(db, project.id, "model-a")).toHaveLength(1);
    expect(listEmbeddingsForProject(db, project.id, "model-b")).toHaveLength(0);
  });

  it("replaceEmbeddingsForFile replaces rather than accumulates", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/a.ts",
      language: "typescript",
      contentHash: "hash",
      sizeBytes: 10,
      modifiedAt: 1000
    });
    replaceEmbeddingsForFile(db, file.id, [
      { chunkStartLine: 1, chunkEndLine: 1, chunkKind: "whole_file", chunkLabel: "", contentHash: "a", model: "m", vector: [1] }
    ]);
    replaceEmbeddingsForFile(db, file.id, [
      { chunkStartLine: 1, chunkEndLine: 2, chunkKind: "whole_file", chunkLabel: "", contentHash: "b", model: "m", vector: [2] }
    ]);
    expect(countEmbeddingsForProject(db, project.id)).toBe(1);
  });

  it("cascades deleting the file to its embeddings", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/a.ts",
      language: "typescript",
      contentHash: "hash",
      sizeBytes: 10,
      modifiedAt: 1000
    });
    replaceEmbeddingsForFile(db, file.id, [
      { chunkStartLine: 1, chunkEndLine: 1, chunkKind: "whole_file", chunkLabel: "", contentHash: "a", model: "m", vector: [1] }
    ]);
    expect(countEmbeddingsForProject(db, project.id)).toBe(1);

    db.prepare(`DELETE FROM files WHERE id = ?`).run(file.id);
    expect(countEmbeddingsForProject(db, project.id)).toBe(0);
  });
});
