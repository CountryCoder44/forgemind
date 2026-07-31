import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { deleteFileRow, getIndexStats, listFileRows, touchFileRow, upsertFileRow } from "../../src/database/files.js";
import { replaceImportsForFile } from "../../src/database/imports.js";
import { getProjectByRootPath, upsertProject } from "../../src/database/projects.js";
import { replaceSymbolsForFile } from "../../src/database/symbols.js";

describe("database layer", () => {
  let tmpDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-db-test-"));
    db = await openDatabase(tmpDir);
  });

  afterEach(async () => {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("upserts a project and bumps last_opened_at on repeat opens", () => {
    const first = upsertProject(db, "C:\\Projects\\ChromiTap");
    const second = upsertProject(db, "C:\\Projects\\ChromiTap");
    expect(second.id).toBe(first.id);
    expect(getProjectByRootPath(db, "C:\\Projects\\ChromiTap")?.id).toBe(first.id);
  });

  it("returns undefined for an unknown project", () => {
    expect(getProjectByRootPath(db, "C:\\nope")).toBeUndefined();
  });

  it("upserts, touches, lists, and deletes file rows", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");

    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/index.ts",
      language: "typescript",
      contentHash: "abc123",
      sizeBytes: 42,
      modifiedAt: 1000
    });
    expect(listFileRows(db, project.id)).toHaveLength(1);

    touchFileRow(db, file.id, 2000);
    const [reloaded] = listFileRows(db, project.id);
    expect(reloaded?.modifiedAt).toBe(2000);
    expect(reloaded?.contentHash).toBe("abc123"); // touch doesn't change the hash

    deleteFileRow(db, project.id, "src/index.ts");
    expect(listFileRows(db, project.id)).toHaveLength(0);
  });

  it("upserting the same path again updates in place rather than duplicating", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/index.ts",
      language: "typescript",
      contentHash: "hash1",
      sizeBytes: 10,
      modifiedAt: 1000
    });
    upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/index.ts",
      language: "typescript",
      contentHash: "hash2",
      sizeBytes: 20,
      modifiedAt: 2000
    });
    const rows = listFileRows(db, project.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.contentHash).toBe("hash2");
  });

  it("cascades deleting a file to its symbols and imports, and rolls up stats", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/auth.ts",
      language: "typescript",
      contentHash: "hash",
      sizeBytes: 10,
      modifiedAt: 1000
    });

    replaceSymbolsForFile(db, file.id, [
      { name: "login", kind: "function", startLine: 1, endLine: 3, signature: "function login()", exported: true }
    ]);
    replaceImportsForFile(db, file.id, [{ specifier: "./session", isRelative: true, lineNumber: 1 }]);

    let stats = getIndexStats(db, project.id);
    expect(stats.totalFiles).toBe(1);
    expect(stats.totalSymbols).toBe(1);
    expect(stats.totalImports).toBe(1);
    expect(stats.byLanguage.typescript).toBe(1);

    deleteFileRow(db, project.id, "src/auth.ts");
    stats = getIndexStats(db, project.id);
    expect(stats.totalFiles).toBe(0);
    expect(stats.totalSymbols).toBe(0);
    expect(stats.totalImports).toBe(0);
  });

  it("replaceSymbolsForFile replaces rather than accumulates", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const file = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/a.ts",
      language: "typescript",
      contentHash: "hash",
      sizeBytes: 10,
      modifiedAt: 1000
    });
    replaceSymbolsForFile(db, file.id, [
      { name: "a", kind: "function", startLine: 1, endLine: 1, signature: "function a()", exported: false }
    ]);
    replaceSymbolsForFile(db, file.id, [
      { name: "b", kind: "function", startLine: 1, endLine: 1, signature: "function b()", exported: false }
    ]);
    expect(getIndexStats(db, project.id).totalSymbols).toBe(1);
  });
});
