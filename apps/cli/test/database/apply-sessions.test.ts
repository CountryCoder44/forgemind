import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getApplySession,
  insertApplySession,
  listOpenApplySessions,
  markSessionDiscarded
} from "../../src/database/apply-sessions.js";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { upsertProject } from "../../src/database/projects.js";

describe("apply_sessions table", () => {
  let tmpDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-apply-sessions-test-"));
    db = await openDatabase(tmpDir);
  });

  afterEach(async () => {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("inserts and retrieves a session", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const id = insertApplySession(db, {
      projectId: project.id,
      repoPath: "C:\\Projects\\ChromiTap",
      worktreePath: "C:\\AppData\\fireback\\worktrees\\s1",
      branchName: "fireback/apply-1",
      baseCommit: "abc123",
      commitSha: "def456",
      filesChanged: 2
    });

    const session = getApplySession(db, id);
    expect(session?.status).toBe("open");
    expect(session?.branchName).toBe("fireback/apply-1");
    expect(session?.filesChanged).toBe(2);
  });

  it("returns undefined for an unknown id", () => {
    expect(getApplySession(db, 999)).toBeUndefined();
  });

  it("lists only open sessions for a project, newest first", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    const first = insertApplySession(db, {
      projectId: project.id,
      repoPath: "C:\\Projects\\ChromiTap",
      worktreePath: "wt1",
      branchName: "b1",
      baseCommit: "a",
      commitSha: "b",
      filesChanged: 1
    });
    const second = insertApplySession(db, {
      projectId: project.id,
      repoPath: "C:\\Projects\\ChromiTap",
      worktreePath: "wt2",
      branchName: "b2",
      baseCommit: "a",
      commitSha: "b",
      filesChanged: 1
    });

    markSessionDiscarded(db, first);

    const open = listOpenApplySessions(db, project.id);
    expect(open.map((s) => s.id)).toEqual([second]);
  });
});
