import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCommittedFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import { applyApprovedPatches } from "./apply-service.js";

describe("applyApprovedPatches", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;

  beforeEach(async () => {
    repo = await createCommittedFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-apply-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("applies an approved patch in an isolated worktree, leaving the real repo untouched", async () => {
    const originalContent = await fs.readFile(path.join(repo.dir, "src/auth.ts"), "utf8");

    const result = await applyApprovedPatches(repo.dir, "Fix login", "test-model", "Fix login to validate the session", [
      {
        path: "src/auth.ts",
        originalExcerpt: "return true;",
        replacementExcerpt: "return validateSession(user);",
        explanation: "Actually check the session",
        confidence: "high",
        diff: "irrelevant for this test - apply re-validates against current content"
      }
    ]);

    expect(result.discardedEmpty).toBe(false);
    expect(result.appliedPaths).toEqual(["src/auth.ts"]);
    expect(result.sessionId).toBeGreaterThan(0);
    expect(result.finalDiff).toContain("+  return validateSession(user);");

    const afterContent = await fs.readFile(path.join(repo.dir, "src/auth.ts"), "utf8");
    expect(afterContent).toBe(originalContent);

    const worktreeContent = await fs.readFile(path.join(result.worktreePath, "src/auth.ts"), "utf8");
    expect(worktreeContent).toContain("return validateSession(user);");
  }, 20_000);

  it("reports discardedEmpty when the patch no longer matches the current content", async () => {
    const result = await applyApprovedPatches(repo.dir, "Fix login", "test-model", "Stale patch", [
      {
        path: "src/auth.ts",
        originalExcerpt: "this text is not in the file",
        replacementExcerpt: "x",
        explanation: "stale",
        confidence: "low",
        diff: "n/a"
      }
    ]);

    expect(result.discardedEmpty).toBe(true);
    expect(result.appliedPaths).toEqual([]);
    expect(result.skippedPaths).toHaveLength(1);
  }, 20_000);
});
