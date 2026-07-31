import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import {
  getCurrentDefaultModel,
  getCurrentPermissionMode,
  getCurrentRepository,
  getPermissionModeForRepo,
  listRecentRepositories,
  openRepositoryAndRemember,
  setDefaultModel,
  setPermissionMode
} from "./repository-service.js";

/**
 * This module has zero Electron dependency (see its own comment for why), so it's tested here
 * exactly like a CLI command: real fixture git repos, a real temp app-data directory, no mocks.
 */
describe("repository-service", () => {
  let repoA: FixtureRepo;
  let repoB: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;

  beforeEach(async () => {
    repoA = await createFixtureRepo({ "src/index.ts": "export const a = 1;\n" });
    repoB = await createFixtureRepo({ "README.md": "# repo b\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repoA.cleanup();
    await repoB.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("getCurrentRepository returns null when nothing has ever been opened", async () => {
    expect(await getCurrentRepository()).toBeNull();
  });

  it("openRepositoryAndRemember summarizes the repo and makes it the current one", async () => {
    const summary = await openRepositoryAndRemember(repoA.dir);
    expect(summary.fileCount).toBe(1);
    expect(summary.truncated).toBe(false);

    const current = await getCurrentRepository();
    expect(current?.rootPath).toBe(summary.rootPath);
  });

  it("getCurrentRepository returns null if the last-opened repo no longer exists on disk", async () => {
    await openRepositoryAndRemember(repoA.dir);
    await repoA.cleanup();
    expect(await getCurrentRepository()).toBeNull();
  });

  it("listRecentRepositories reflects open order, most recent first", async () => {
    const summaryA = await openRepositoryAndRemember(repoA.dir);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const summaryB = await openRepositoryAndRemember(repoB.dir);

    const recent = await listRecentRepositories();
    expect(recent.map((r) => r.rootPath)).toEqual([summaryB.rootPath, summaryA.rootPath]);
  });

  it("new repositories default to explain-only with no model override", async () => {
    const summary = await openRepositoryAndRemember(repoA.dir);
    expect(summary.permissionMode).toBe("explain-only");
    expect(summary.defaultModel).toBeUndefined();

    expect(await getCurrentPermissionMode()).toBe("explain-only");
    expect(await getCurrentDefaultModel()).toBeUndefined();
  });

  it("setPermissionMode and setDefaultModel persist and are reflected everywhere that reads settings", async () => {
    const opened = await openRepositoryAndRemember(repoA.dir);

    const afterMode = await setPermissionMode(opened.rootPath, "suggest-changes");
    expect(afterMode.permissionMode).toBe("suggest-changes");
    expect(await getCurrentPermissionMode()).toBe("suggest-changes");
    expect(await getPermissionModeForRepo(opened.rootPath)).toBe("suggest-changes");

    const afterModel = await setDefaultModel(opened.rootPath, "qwen2.5-coder:7b");
    expect(afterModel.defaultModel).toBe("qwen2.5-coder:7b");
    expect(await getCurrentDefaultModel()).toBe("qwen2.5-coder:7b");

    const cleared = await setDefaultModel(opened.rootPath, null);
    expect(cleared.defaultModel).toBeUndefined();
  });

  it("setPermissionMode/setDefaultModel work even for a repo that hasn't been opened yet", async () => {
    const summary = await setPermissionMode(repoB.dir, "approved-editing");
    expect(summary.permissionMode).toBe("approved-editing");
    expect(await getPermissionModeForRepo(repoB.dir)).toBe("approved-editing");
  });
});
