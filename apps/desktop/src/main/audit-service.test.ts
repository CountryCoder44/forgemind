import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearAudit, listAuditEntries } from "./audit-service.js";

describe("audit-service", () => {
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;

  beforeEach(async () => {
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-audit-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("returns an empty list before anything has been logged", async () => {
    expect(await listAuditEntries()).toEqual([]);
  });

  it("reflects entries appended by other services and can be cleared", async () => {
    const { appendAuditEntry } = await import("@fireback/cli/dist/audit-log.js");
    await appendAuditEntry(appDataDir, {
      type: "command-execution",
      timestamp: new Date().toISOString(),
      repoPath: "C:\\Projects\\ChromiTap",
      command: "npm run test",
      exitCode: 0,
      timedOut: false,
      truncated: false,
      durationMs: 100
    });

    const entries = await listAuditEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("command-execution");

    await clearAudit();
    expect(await listAuditEntries()).toEqual([]);
  });

  it("respects the limit argument", async () => {
    const { appendAuditEntry } = await import("@fireback/cli/dist/audit-log.js");
    for (let i = 0; i < 3; i++) {
      await appendAuditEntry(appDataDir, {
        type: "command-execution",
        timestamp: new Date().toISOString(),
        repoPath: "C:\\Projects\\ChromiTap",
        command: `npm run test-${i}`,
        exitCode: 0,
        timedOut: false,
        truncated: false,
        durationMs: 100
      });
    }

    const entries = await listAuditEntries(2);
    expect(entries).toHaveLength(2);
  });
});
