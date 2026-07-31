import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createWorktree, deleteBranch, getCurrentCommit, removeWorktree } from "../../src/apply/git-worktree.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { runRepairLoop } from "../../src/repair/repair-loop.js";
import { createFakeChatProvider } from "../helpers/fake-chat-provider.js";
import { createCommittedFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

const BUGGY_MATH_JS = "module.exports.add = function add(a, b) {\n  return a - b;\n};\n";
const TEST_RUNNER_JS = [
  "const { add } = require('./src/math.js');",
  "if (add(2, 3) !== 5) {",
  "  console.error('FAIL: add(2,3) expected 5, got ' + add(2, 3));",
  "  process.exit(1);",
  "}",
  "console.log('PASS');",
  "process.exit(0);"
].join("\n");

const FIX_PROPOSAL_JSON = JSON.stringify({
  summary: "Fix add() to use addition instead of subtraction",
  patches: [
    {
      path: "src/math.js",
      originalExcerpt: "return a - b;",
      replacementExcerpt: "return a + b;",
      explanation: "The function was subtracting instead of adding",
      confidence: "high"
    }
  ]
});

const STALE_PROPOSAL_JSON = JSON.stringify({
  summary: "Attempt a fix against content that no longer matches",
  patches: [
    {
      path: "src/math.js",
      originalExcerpt: "this text does not appear in the file",
      replacementExcerpt: "return a + b;",
      explanation: "guessing",
      confidence: "low"
    }
  ]
});

describe("runRepairLoop", () => {
  let repo: FixtureRepo;
  let worktreesParent: string;
  let worktreePath: string;
  let branchName: string;

  async function setUpWorktree(): Promise<ReturnType<typeof openRepository>> {
    repo = await createCommittedFixtureRepo({
      "src/math.js": BUGGY_MATH_JS,
      "test-runner.js": TEST_RUNNER_JS,
      "package.json": JSON.stringify({ scripts: { test: "node test-runner.js" } })
    });
    worktreesParent = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-repair-worktrees-"));
    worktreePath = path.join(worktreesParent, "session");
    branchName = "fireback/repair-test";
    const baseCommit = await getCurrentCommit(repo.dir);
    await createWorktree(repo.dir, worktreePath, branchName, baseCommit);
    return openRepository(worktreePath);
  }

  afterEach(async () => {
    await removeWorktree(repo.dir, worktreePath).catch(() => {});
    await deleteBranch(repo.dir, branchName).catch(() => {});
    await repo.cleanup();
    // maxRetries/retryDelay: under full-suite parallel load, Windows can briefly hold a file
    // handle open past process exit (e.g. AV scanning), so an immediate rm can hit EBUSY.
    await fs.rm(worktreesParent, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }, 20_000);

  it("resolves on the first attempt when the model's fix actually corrects the bug", async () => {
    const worktreeHandle = await setUpWorktree();
    const provider = createFakeChatProvider([FIX_PROPOSAL_JSON]);

    const result = await runRepairLoop(provider, "fake-model", worktreeHandle, "test");

    expect(result.resolved).toBe(true);
    expect(result.stopReason).toBe("resolved");
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]?.applyResult?.appliedPaths).toEqual(["src/math.js"]);
    expect(result.attempts[0]?.commitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(result.finalVerification.exitCode).toBe(0);

    // The fix landed in the worktree...
    const worktreeContent = await fs.readFile(path.join(worktreePath, "src/math.js"), "utf8");
    expect(worktreeContent).toContain("return a + b;");
    // ...but the original repository is untouched.
    const originalContent = await fs.readFile(path.join(repo.dir, "src/math.js"), "utf8");
    expect(originalContent).toBe(BUGGY_MATH_JS);
  }, 20_000);

  it("returns resolved:true with zero attempts when the check already passes", async () => {
    repo = await createCommittedFixtureRepo({
      "src/math.js": "module.exports.add = function add(a, b) {\n  return a + b;\n};\n",
      "test-runner.js": TEST_RUNNER_JS,
      "package.json": JSON.stringify({ scripts: { test: "node test-runner.js" } })
    });
    worktreesParent = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-repair-worktrees-"));
    worktreePath = path.join(worktreesParent, "session");
    branchName = "fireback/repair-test-passing";
    const baseCommit = await getCurrentCommit(repo.dir);
    await createWorktree(repo.dir, worktreePath, branchName, baseCommit);
    const worktreeHandle = await openRepository(worktreePath);

    const provider = createFakeChatProvider([FIX_PROPOSAL_JSON]);
    const result = await runRepairLoop(provider, "fake-model", worktreeHandle, "test");

    expect(result.resolved).toBe(true);
    expect(result.attempts).toHaveLength(0);
  }, 20_000);

  it("exhausts attempts and reports max-attempts when fixes never actually resolve the bug", async () => {
    const worktreeHandle = await setUpWorktree();
    // Always proposes a patch against content that isn't there - never applies, so verification
    // never even gets a chance to re-run, but the loop should still burn through every attempt.
    const provider = createFakeChatProvider([STALE_PROPOSAL_JSON]);

    const result = await runRepairLoop(provider, "fake-model", worktreeHandle, "test", { maxAttempts: 3 });

    expect(result.resolved).toBe(false);
    expect(result.stopReason).toBe("max-attempts");
    expect(result.attempts).toHaveLength(3);
    for (const attempt of result.attempts) {
      expect(attempt.applyResult?.appliedPaths).toEqual([]);
      expect(attempt.followUpVerification).toBeUndefined();
    }

    // Still untouched - nothing ever actually applied.
    const worktreeContent = await fs.readFile(path.join(worktreePath, "src/math.js"), "utf8");
    expect(worktreeContent).toBe(BUGGY_MATH_JS);
  }, 20_000);

  it("stops with too-many-files when a proposal exceeds the changed-file limit", async () => {
    const worktreeHandle = await setUpWorktree();
    const multiFileProposal = JSON.stringify({
      summary: "Touches two files",
      patches: [
        { path: "src/math.js", originalExcerpt: "return a - b;", replacementExcerpt: "return a + b;", explanation: "e", confidence: "high" },
        { path: "test-runner.js", originalExcerpt: "PASS", replacementExcerpt: "OK", explanation: "e", confidence: "high" }
      ]
    });
    const provider = createFakeChatProvider([multiFileProposal]);

    const result = await runRepairLoop(provider, "fake-model", worktreeHandle, "test", { maxChangedFiles: 1 });

    expect(result.resolved).toBe(false);
    expect(result.stopReason).toBe("too-many-files");
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0]?.tooManyFiles).toBe(true);
  }, 20_000);

  it("stops with max-duration before making any attempt when the duration budget is already exhausted", async () => {
    const worktreeHandle = await setUpWorktree();
    const provider = createFakeChatProvider([FIX_PROPOSAL_JSON]);

    const result = await runRepairLoop(provider, "fake-model", worktreeHandle, "test", { maxDurationMs: -1 });

    expect(result.resolved).toBe(false);
    expect(result.stopReason).toBe("max-duration");
    expect(result.attempts).toHaveLength(0);
  }, 20_000);

  it("includes active project memory in the system prompt sent to the model", async () => {
    const worktreeHandle = await setUpWorktree();
    const provider = createFakeChatProvider([FIX_PROPOSAL_JSON]);

    await runRepairLoop(provider, "fake-model", worktreeHandle, "test", {
      memories: [
        {
          id: 1,
          projectId: 1,
          category: "security-rules",
          text: "Never log API keys.",
          source: "user",
          relatedFiles: [],
          active: true,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ]
    });

    expect(provider.calls).toHaveLength(1);
    const systemMessage = provider.calls[0]?.find((m) => m.role === "system");
    expect(systemMessage?.content).toContain("PROJECT MEMORY");
    expect(systemMessage?.content).toContain("[security-rules] Never log API keys.");
  }, 20_000);
});
