import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PathTraversalError, SymlinkEscapeError } from "../../src/repository/errors.js";
import { listDirectory } from "../../src/repository/list-directory.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { readRepositoryFile } from "../../src/repository/read-file.js";
import { createFixtureRepo, symlinksAreSupported, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("path safety: traversal", () => {
  let repo: FixtureRepo;

  beforeAll(async () => {
    repo = await createFixtureRepo({ "src/index.ts": "console.log(1);" });
  });

  afterAll(async () => {
    await repo.cleanup();
  });

  it("rejects reading a file outside the repository via ../", async () => {
    const handle = await openRepository(repo.dir);
    await expect(readRepositoryFile(handle, "../../../../etc/passwd")).rejects.toThrow(PathTraversalError);
  });

  it("rejects listing a directory outside the repository via ../", async () => {
    const handle = await openRepository(repo.dir);
    await expect(listDirectory(handle, "..")).rejects.toThrow(PathTraversalError);
  });

  it("allows reading a normal nested file", async () => {
    const handle = await openRepository(repo.dir);
    const file = await readRepositoryFile(handle, "src/index.ts");
    expect(file.content).toBe("console.log(1);");
  });
});

// Computed at module load (top-level await) so it's available before `describe.skipIf` is evaluated
// during test collection - Windows commonly disallows symlink creation without Developer Mode/admin.
const symlinksSupported = await symlinksAreSupported();

describe.skipIf(!symlinksSupported)("path safety: symlink escape", () => {
  let repo: FixtureRepo;
  let outsideDir: string;

  beforeAll(async () => {
    outsideDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-outside-"));
    await fs.writeFile(path.join(outsideDir, "secret.txt"), "top secret", "utf8");

    repo = await createFixtureRepo({ "README.md": "hello" });
    await fs.symlink(path.join(outsideDir, "secret.txt"), path.join(repo.dir, "escape-link.txt"));
    await fs.symlink(outsideDir, path.join(repo.dir, "escape-dir"));
  });

  afterAll(async () => {
    await repo.cleanup();
    await fs.rm(outsideDir, { recursive: true, force: true });
  });

  it("rejects reading a symlinked file that escapes the repository root", async () => {
    const handle = await openRepository(repo.dir);
    await expect(readRepositoryFile(handle, "escape-link.txt")).rejects.toThrow(SymlinkEscapeError);
  });

  it("rejects listing a symlinked directory that escapes the repository root", async () => {
    const handle = await openRepository(repo.dir);
    await expect(listDirectory(handle, "escape-dir")).rejects.toThrow(SymlinkEscapeError);
  });
});
