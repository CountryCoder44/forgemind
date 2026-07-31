import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  commitAll,
  createWorktree,
  deleteBranch,
  diffCommits,
  getCurrentCommit,
  isWorkingTreeClean,
  removeWorktree
} from "../../src/apply/git-worktree.js";
import { createCommittedFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("git-worktree operations", () => {
  let repo: FixtureRepo | undefined;
  let worktreesParent: string | undefined;

  afterEach(async () => {
    await repo?.cleanup();
    if (worktreesParent) await fs.rm(worktreesParent, { recursive: true, force: true });
    repo = undefined;
    worktreesParent = undefined;
  });

  it("getCurrentCommit returns HEAD's sha", async () => {
    repo = await createCommittedFixtureRepo({ "a.ts": "const x = 1;\n" });
    const sha = await getCurrentCommit(repo.dir);
    expect(sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it("isWorkingTreeClean reflects uncommitted changes", async () => {
    repo = await createCommittedFixtureRepo({ "a.ts": "const x = 1;\n" });
    expect(await isWorkingTreeClean(repo.dir)).toBe(true);

    await fs.writeFile(path.join(repo.dir, "a.ts"), "const x = 2;\n", "utf8");
    expect(await isWorkingTreeClean(repo.dir)).toBe(false);
  });

  it("creates an isolated worktree, commits inside it, diffs, and leaves the main repo untouched", async () => {
    repo = await createCommittedFixtureRepo({ "a.ts": "const x = 1;\n" });
    worktreesParent = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-worktrees-"));
    const worktreePath = path.join(worktreesParent, "session1");
    const baseCommit = await getCurrentCommit(repo.dir);

    await createWorktree(repo.dir, worktreePath, "fireback/test-branch", baseCommit);

    await fs.writeFile(path.join(worktreePath, "a.ts"), "const x = 2;\n", "utf8");
    const commitSha = await commitAll(worktreePath, "bump x");
    expect(commitSha).toMatch(/^[0-9a-f]{40}$/);

    const diff = await diffCommits(worktreePath, baseCommit, commitSha!);
    expect(diff).toContain("-const x = 1;");
    expect(diff).toContain("+const x = 2;");

    // The main repo's working directory must never be touched by any of this.
    expect(await fs.readFile(path.join(repo.dir, "a.ts"), "utf8")).toBe("const x = 1;\n");

    await removeWorktree(repo.dir, worktreePath);
    await deleteBranch(repo.dir, "fireback/test-branch");

    const exists = await fs
      .stat(worktreePath)
      .then(() => true)
      .catch(() => false);
    expect(exists).toBe(false);
  });

  it("commitAll returns undefined when there is nothing to commit", async () => {
    repo = await createCommittedFixtureRepo({ "a.ts": "const x = 1;\n" });
    worktreesParent = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-worktrees-"));
    const worktreePath = path.join(worktreesParent, "session1");
    const baseCommit = await getCurrentCommit(repo.dir);
    await createWorktree(repo.dir, worktreePath, "fireback/test-branch-2", baseCommit);

    const commitSha = await commitAll(worktreePath, "nothing changed");
    expect(commitSha).toBeUndefined();

    await removeWorktree(repo.dir, worktreePath);
    await deleteBranch(repo.dir, "fireback/test-branch-2");
  });
});
