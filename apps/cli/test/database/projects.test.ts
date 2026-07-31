import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import {
  getProjectByRootPath,
  listRecentProjects,
  setProjectDefaultModel,
  setProjectPermissionMode,
  upsertProject
} from "../../src/database/projects.js";

describe("projects table", () => {
  let tmpDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-projects-test-"));
    db = await openDatabase(tmpDir);
  });

  afterEach(async () => {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("inserts a project on first sight and bumps last_opened_at on a later open", async () => {
    const first = upsertProject(db, "C:\\Projects\\ChromiTap");
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = upsertProject(db, "C:\\Projects\\ChromiTap");

    expect(second.id).toBe(first.id);
    expect(second.lastOpenedAt).not.toBe(first.lastOpenedAt);
  });

  it("getProjectByRootPath returns undefined for an unknown path", () => {
    expect(getProjectByRootPath(db, "C:\\nope")).toBeUndefined();
  });

  it("listRecentProjects orders by last_opened_at descending and respects the limit", async () => {
    upsertProject(db, "C:\\Projects\\A");
    await new Promise((resolve) => setTimeout(resolve, 5));
    upsertProject(db, "C:\\Projects\\B");
    await new Promise((resolve) => setTimeout(resolve, 5));
    upsertProject(db, "C:\\Projects\\C");

    const recent = listRecentProjects(db);
    expect(recent.map((p) => p.rootPath)).toEqual(["C:\\Projects\\C", "C:\\Projects\\B", "C:\\Projects\\A"]);

    expect(listRecentProjects(db, 2).map((p) => p.rootPath)).toEqual(["C:\\Projects\\C", "C:\\Projects\\B"]);
  });

  it("re-opening a project moves it back to the front of the recent list", async () => {
    upsertProject(db, "C:\\Projects\\A");
    await new Promise((resolve) => setTimeout(resolve, 5));
    upsertProject(db, "C:\\Projects\\B");
    await new Promise((resolve) => setTimeout(resolve, 5));
    upsertProject(db, "C:\\Projects\\A");

    expect(listRecentProjects(db).map((p) => p.rootPath)).toEqual(["C:\\Projects\\A", "C:\\Projects\\B"]);
  });

  it("defaults permissionMode to explain-only and defaultModel to undefined for a new project", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    expect(project.permissionMode).toBe("explain-only");
    expect(project.defaultModel).toBeUndefined();
  });

  it("setProjectDefaultModel sets and clears the stored model", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    setProjectDefaultModel(db, project.id, "qwen2.5-coder:7b");
    expect(getProjectByRootPath(db, project.rootPath)?.defaultModel).toBe("qwen2.5-coder:7b");

    setProjectDefaultModel(db, project.id, null);
    expect(getProjectByRootPath(db, project.rootPath)?.defaultModel).toBeUndefined();
  });

  it("setProjectPermissionMode updates the stored mode", () => {
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");
    setProjectPermissionMode(db, project.id, "approved-editing");
    expect(getProjectByRootPath(db, project.rootPath)?.permissionMode).toBe("approved-editing");
  });
});
