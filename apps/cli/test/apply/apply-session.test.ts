import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyPatchProposal, discardApplySession } from "../../src/apply/apply-session.js";
import { ApplySessionNotFoundError, TooManyChangedFilesError, WorkingTreeDirtyError } from "../../src/apply/errors.js";
import type { SavedPatchProposalFile } from "../../src/apply/saved-proposal-schema.js";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { getApplySession } from "../../src/database/apply-sessions.js";
import { createCommittedFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

const execFileAsync = promisify(execFile);

function makeProposal(repoPath: string, overrides: Partial<SavedPatchProposalFile> = {}): SavedPatchProposalFile {
  return {
    task: "Fix login",
    repoPath,
    model: "test-model",
    generatedAt: new Date().toISOString(),
    summary: "Validate the session instead of always succeeding",
    patches: [
      {
        path: "src/auth.ts",
        originalExcerpt: "return true;",
        replacementExcerpt: "return validateSession(user);",
        explanation: "Actually check the session",
        confidence: "high",
        diff: ""
      }
    ],
    ...overrides
  };
}

async function directoryExists(dirPath: string): Promise<boolean> {
  return fs
    .stat(dirPath)
    .then((s) => s.isDirectory())
    .catch(() => false);
}

describe("applyPatchProposal", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    repo = await createCommittedFixtureRepo({
      "src/auth.ts": "export function login(user) {\n  return true;\n}\n"
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-apply-appdata-"));
    db = await openDatabase(appDataDir);
  });

  afterEach(async () => {
    db.close();
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("applies a valid patch in an isolated worktree, commits it, and leaves the real repo untouched", async () => {
    const originalContent = await fs.readFile(path.join(repo.dir, "src/auth.ts"), "utf8");

    const result = await applyPatchProposal(db, appDataDir, makeProposal(repo.dir));

    expect(result.discardedEmpty).toBe(false);
    expect(result.appliedPaths).toEqual(["src/auth.ts"]);
    expect(result.skipped).toEqual([]);
    expect(result.commitSha).toMatch(/^[0-9a-f]{40}$/);
    expect(result.finalDiff).toContain("+  return validateSession(user);");
    expect(result.sessionId).toBeGreaterThan(0);

    // The worktree itself has the change...
    const worktreeContent = await fs.readFile(path.join(result.worktreePath, "src/auth.ts"), "utf8");
    expect(worktreeContent).toBe("export function login(user) {\n  return validateSession(user);\n}\n");

    // ...but the real repository's working directory does not.
    const realContent = await fs.readFile(path.join(repo.dir, "src/auth.ts"), "utf8");
    expect(realContent).toBe(originalContent);

    const session = getApplySession(db, result.sessionId);
    expect(session?.status).toBe("open");
    expect(session?.filesChanged).toBe(1);
  });

  it("refuses to apply when the number of changed files exceeds the limit", async () => {
    const proposal = makeProposal(repo.dir, {
      patches: [
        { path: "a.ts", originalExcerpt: "x", replacementExcerpt: "y", explanation: "e", confidence: "high", diff: "" },
        { path: "b.ts", originalExcerpt: "x", replacementExcerpt: "y", explanation: "e", confidence: "high", diff: "" }
      ]
    });

    await expect(applyPatchProposal(db, appDataDir, proposal, { maxChangedFiles: 1 })).rejects.toThrow(
      TooManyChangedFilesError
    );

    // Nothing should have been created at all.
    const worktreesDir = path.join(appDataDir, "worktrees");
    expect(await directoryExists(worktreesDir)).toBe(false);
  });

  it("refuses to apply against a dirty working tree unless allowDirty is set", async () => {
    await fs.writeFile(path.join(repo.dir, "src/auth.ts"), "export function login(user) {\n  return false;\n}\n", "utf8");

    await expect(applyPatchProposal(db, appDataDir, makeProposal(repo.dir))).rejects.toThrow(WorkingTreeDirtyError);
  });

  it("proceeds against a dirty working tree when allowDirty is set", async () => {
    await fs.writeFile(path.join(repo.dir, "README.md"), "uncommitted change\n", "utf8");

    const result = await applyPatchProposal(db, appDataDir, makeProposal(repo.dir), { allowDirty: true });
    expect(result.discardedEmpty).toBe(false);
  });

  it("skips a stale patch and cleans up the worktree automatically when nothing is left valid", async () => {
    // Commit a change that removes the excerpt the patch expects, so it's stale at apply time.
    await fs.writeFile(path.join(repo.dir, "src/auth.ts"), "export function login(user) {\n  return false;\n}\n", "utf8");
    await execFileAsync("git", ["commit", "-am", "change return value"], { cwd: repo.dir });

    const result = await applyPatchProposal(db, appDataDir, makeProposal(repo.dir));

    expect(result.discardedEmpty).toBe(true);
    expect(result.appliedPaths).toEqual([]);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0]?.status).toBe("stale");
    expect(await directoryExists(result.worktreePath)).toBe(false);
  });

  it("flags a file with a parse warning but still applies it", async () => {
    const proposal = makeProposal(repo.dir, {
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return (;", // deliberately broken syntax
          explanation: "introduce a syntax error on purpose",
          confidence: "low",
          diff: ""
        }
      ]
    });

    const result = await applyPatchProposal(db, appDataDir, proposal);
    expect(result.discardedEmpty).toBe(false);
    expect(result.appliedPaths).toEqual(["src/auth.ts"]);
    expect(result.parseWarnings).toEqual([{ path: "src/auth.ts" }]);
  });
});

describe("discardApplySession", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    repo = await createCommittedFixtureRepo({
      "src/auth.ts": "export function login(user) {\n  return true;\n}\n"
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-discard-appdata-"));
    db = await openDatabase(appDataDir);
  });

  afterEach(async () => {
    db.close();
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("removes the worktree, deletes the branch, and marks the session discarded", async () => {
    const result = await applyPatchProposal(db, appDataDir, makeProposal(repo.dir));

    const discarded = await discardApplySession(db, result.sessionId);
    expect(discarded.status).toBe("discarded");
    expect(await directoryExists(result.worktreePath)).toBe(false);

    const { stdout } = await execFileAsync("git", ["branch", "--list", result.branchName], { cwd: repo.dir });
    expect(stdout.trim()).toBe("");

    expect(getApplySession(db, result.sessionId)?.status).toBe("discarded");
  });

  it("is idempotent when discarding an already-discarded session", async () => {
    const result = await applyPatchProposal(db, appDataDir, makeProposal(repo.dir));
    await discardApplySession(db, result.sessionId);
    const secondCall = await discardApplySession(db, result.sessionId);
    expect(secondCall.status).toBe("discarded");
  });

  it("throws ApplySessionNotFoundError for an unknown session id", async () => {
    await expect(discardApplySession(db, 999_999)).rejects.toThrow(ApplySessionNotFoundError);
  });
});
