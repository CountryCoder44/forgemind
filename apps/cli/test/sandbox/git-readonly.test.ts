import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getGitDiff, getGitStatus } from "../../src/sandbox/git-readonly.js";
import { createCommittedFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("git-readonly commands", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("getGitStatus reports an untracked file", async () => {
    repo = await createCommittedFixtureRepo({ "a.ts": "const x = 1;\n" });
    await fs.writeFile(path.join(repo.dir, "b.ts"), "const y = 2;\n", "utf8");

    const result = await getGitStatus(repo.dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("b.ts");
  });

  it("getGitDiff reports a modification to a tracked file", async () => {
    repo = await createCommittedFixtureRepo({ "a.ts": "const x = 1;\n" });
    await fs.writeFile(path.join(repo.dir, "a.ts"), "const x = 2;\n", "utf8");

    const result = await getGitDiff(repo.dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("-const x = 1;");
    expect(result.stdout).toContain("+const x = 2;");
  });
});
