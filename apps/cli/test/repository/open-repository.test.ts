import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NotAGitRepositoryError, RepositoryNotFoundError } from "../../src/repository/errors.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("openRepository", () => {
  let repo: FixtureRepo | undefined;
  let plainDir: string | undefined;

  afterEach(async () => {
    await repo?.cleanup();
    if (plainDir) await fs.rm(plainDir, { recursive: true, force: true });
    repo = undefined;
    plainDir = undefined;
  });

  it("opens a valid Git repository", async () => {
    repo = await createFixtureRepo({ "README.md": "hello" });
    const handle = await openRepository(repo.dir);
    expect(handle.rootPath).toBe(path.resolve(repo.dir));
    expect(handle.realRootPath).toBeTruthy();
  });

  it("rejects a path that does not exist", async () => {
    await expect(openRepository(path.join(os.tmpdir(), "fireback-does-not-exist-xyz"))).rejects.toThrow(
      RepositoryNotFoundError
    );
  });

  it("rejects a directory that is not a Git repository", async () => {
    plainDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-not-git-"));
    await fs.writeFile(path.join(plainDir, "file.txt"), "hi", "utf8");
    await expect(openRepository(plainDir)).rejects.toThrow(NotAGitRepositoryError);
  });
});
