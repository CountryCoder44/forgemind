import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSavedRepairReport, saveRepairReport } from "../../src/repair/save-report.js";
import type { RepairLoopResult } from "../../src/repair/types.js";

describe("buildSavedRepairReport / saveRepairReport", () => {
  let appDataDir: string;

  beforeEach(async () => {
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-repair-report-test-"));
  });

  afterEach(async () => {
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("builds a summarized report and saves it under repairs/", async () => {
    const result: RepairLoopResult = {
      resolved: true,
      stopReason: "resolved",
      attempts: [
        {
          attempt: 1,
          triggeringVerification: {
            command: "npm run test",
            exitCode: 1,
            stdout: "",
            stderr: "fail",
            durationMs: 10,
            timedOut: false,
            truncatedStdout: false,
            truncatedStderr: false
          },
          proposal: { summary: "Fix it", patches: [] } as never,
          applyResult: { appliedPaths: ["src/a.ts"], skipped: [], parseWarnings: [] },
          followUpVerification: {
            command: "npm run test",
            exitCode: 0,
            stdout: "PASS",
            stderr: "",
            durationMs: 10,
            timedOut: false,
            truncatedStdout: false,
            truncatedStderr: false
          }
        }
      ],
      finalVerification: {
        command: "npm run test",
        exitCode: 0,
        stdout: "PASS",
        stderr: "",
        durationMs: 10,
        timedOut: false,
        truncatedStdout: false,
        truncatedStderr: false
      }
    };

    const report = buildSavedRepairReport(7, "C:\\repo", "C:\\worktree", "test", "fake-model", result, undefined);
    expect(report.resolved).toBe(true);
    expect(report.attempts).toEqual([{ attempt: 1, summary: "Fix it", appliedPaths: ["src/a.ts"], passed: true }]);

    const filePath = await saveRepairReport(appDataDir, report);
    expect(path.dirname(filePath)).toBe(path.join(appDataDir, "repairs"));
    expect(path.basename(filePath)).toMatch(/^repair-.*-session-7\.json$/);

    const saved = JSON.parse(await fs.readFile(filePath, "utf8"));
    expect(saved.sessionId).toBe(7);
  });
});
