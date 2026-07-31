import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { getProjectByRootPath } from "../../src/database/projects.js";
import { indexRepository } from "../../src/indexer/index-repository.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("indexRepository", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    repo = await createFixtureRepo({
      "src/auth.ts": "export function login(user: string) {\n  return user;\n}\n",
      "README.md": "# demo\n"
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-index-appdata-"));
    db = await openDatabase(appDataDir);
  });

  afterEach(async () => {
    db.close();
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("indexes new files, extracting symbols for parseable languages and skipping others", async () => {
    const handle = await openRepository(repo.dir);
    const summary = await indexRepository(db, handle);

    expect(summary.filesScanned).toBe(2);
    expect(summary.filesIndexed).toBe(2);
    expect(summary.filesUnchanged).toBe(0);
    expect(summary.symbolsExtracted).toBe(1);
    expect(summary.stats.totalFiles).toBe(2);
    expect(summary.stats.byLanguage.typescript).toBe(1);
    expect(summary.stats.byLanguage.other).toBe(1);
    expect(summary.stats.totalSymbols).toBe(1);
  });

  it("skips unchanged files on the next run via the mtime fast path", async () => {
    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);

    const summary = await indexRepository(db, handle);
    expect(summary.filesIndexed).toBe(0);
    expect(summary.filesUnchanged).toBe(2);
  });

  it("treats a touched-but-unchanged file as unchanged via the content-hash fast path", async () => {
    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);

    const filePath = path.join(repo.dir, "src/auth.ts");
    const future = new Date(Date.now() + 60_000);
    await fs.utimes(filePath, future, future);

    const summary = await indexRepository(db, handle);
    expect(summary.filesIndexed).toBe(0);
    expect(summary.filesUnchanged).toBe(2);
    expect(summary.stats.totalSymbols).toBe(1); // untouched, not re-extracted
  });

  it("re-extracts symbols when a file's content actually changes", async () => {
    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);

    const filePath = path.join(repo.dir, "src/auth.ts");
    await fs.writeFile(
      filePath,
      "export function login(user: string) {\n  return user;\n}\nexport function logout() {}\n",
      "utf8"
    );
    const future = new Date(Date.now() + 60_000);
    await fs.utimes(filePath, future, future);

    const summary = await indexRepository(db, handle);
    expect(summary.filesIndexed).toBe(1);
    expect(summary.stats.totalSymbols).toBe(2);
  });

  it("removes files (and their symbols) that no longer exist on disk", async () => {
    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);

    await fs.rm(path.join(repo.dir, "src/auth.ts"));

    const summary = await indexRepository(db, handle);
    expect(summary.filesRemoved).toBe(1);
    expect(summary.stats.totalFiles).toBe(1);
    expect(summary.stats.totalSymbols).toBe(0);
  });

  it("force reindexes every file even when unchanged", async () => {
    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);

    const summary = await indexRepository(db, handle, { force: true });
    expect(summary.filesIndexed).toBe(2);
    expect(summary.filesUnchanged).toBe(0);
  });

  it("registers the repository as a project in the database", async () => {
    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);
    expect(getProjectByRootPath(db, handle.rootPath)).toBeDefined();
  });
});
