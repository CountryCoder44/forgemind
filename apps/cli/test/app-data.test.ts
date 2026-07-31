import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAppDataDir, loadState, saveState } from "../src/app-data.js";

describe("getAppDataDir", () => {
  it("prefers FIREBACK_APP_DATA_DIR when set", () => {
    expect(getAppDataDir({ FIREBACK_APP_DATA_DIR: "C:\\custom\\dir" })).toBe("C:\\custom\\dir");
  });

  it("falls back to APPDATA/fireback on Windows", () => {
    expect(getAppDataDir({ APPDATA: "C:\\Users\\test\\AppData\\Roaming" })).toBe(
      path.join("C:\\Users\\test\\AppData\\Roaming", "fireback")
    );
  });
});

describe("loadState / saveState", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-appdata-test-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("returns an empty state when nothing has been saved yet", async () => {
    expect(await loadState(tmpDir)).toEqual({});
  });

  it("persists and reloads the last-opened repository path", async () => {
    await saveState(tmpDir, { lastOpenedRepoPath: "C:\\Projects\\ChromiTap" });
    expect(await loadState(tmpDir)).toEqual({ lastOpenedRepoPath: "C:\\Projects\\ChromiTap" });
  });
});
