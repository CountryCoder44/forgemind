import { afterEach, describe, expect, it } from "vitest";
import { IgnoredFileError } from "../../src/repository/errors.js";
import { listDirectory } from "../../src/repository/list-directory.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { readRepositoryFile } from "../../src/repository/read-file.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("ignore rules and secret-file exclusion", () => {
  let repo: FixtureRepo | undefined;

  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("excludes default-ignored paths (.git, node_modules) from directory listings", async () => {
    repo = await createFixtureRepo({
      "README.md": "hello",
      "node_modules/some-pkg/index.js": "module.exports = {};"
    });
    const handle = await openRepository(repo.dir);
    const entries = await listDirectory(handle);
    expect(entries.map((e) => e.name)).not.toContain("node_modules");
    expect(entries.map((e) => e.name)).not.toContain(".git");
    expect(entries.map((e) => e.name)).toContain("README.md");
  });

  it("excludes a .env file from directory listings and refuses to read it even if requested directly", async () => {
    repo = await createFixtureRepo({
      "README.md": "hello",
      ".env": "API_KEY=supersecret"
    });
    const handle = await openRepository(repo.dir);

    const entries = await listDirectory(handle);
    expect(entries.map((e) => e.name)).not.toContain(".env");

    await expect(readRepositoryFile(handle, ".env")).rejects.toThrow(IgnoredFileError);
  });

  it("respects extra patterns from the repository's own .gitignore", async () => {
    repo = await createFixtureRepo({
      "README.md": "hello",
      ".gitignore": "*.secret\n",
      "notes.secret": "do not include me"
    });
    const handle = await openRepository(repo.dir);
    const entries = await listDirectory(handle);
    expect(entries.map((e) => e.name)).not.toContain("notes.secret");
  });

  it("respects extra patterns from .firebackignore", async () => {
    repo = await createFixtureRepo({
      "README.md": "hello",
      ".firebackignore": "internal-notes/\n",
      "internal-notes/plan.md": "do not include me"
    });
    const handle = await openRepository(repo.dir);
    const entries = await listDirectory(handle);
    expect(entries.map((e) => e.name)).not.toContain("internal-notes");
  });
});
