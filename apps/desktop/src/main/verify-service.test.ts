import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";
import { runVerification } from "./verify-service.js";

describe("runVerification", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;

  beforeEach(async () => {
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-verify-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("runs the configured script and logs an audit entry", async () => {
    repo = await createFixtureRepo({
      "package.json": JSON.stringify({ scripts: { test: "node -e \"console.log('ok')\"" } })
    });
    const { saveState } = await import("@fireback/cli/dist/app-data.js");
    await saveState(appDataDir, { lastOpenedRepoPath: repo.dir });

    const outcome = await runVerification("test");

    expect(outcome.ranAt).toBe(true);
    if (outcome.ranAt) {
      expect(outcome.exitCode).toBe(0);
      expect(outcome.stdout).toContain("ok");
    }

    const { readAuditEntries } = await import("@fireback/cli/dist/audit-log.js");
    const entries = await readAuditEntries(appDataDir);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("command-execution");
  }, 20_000);

  it("reports ranAt:false when no matching script is configured", async () => {
    repo = await createFixtureRepo({ "package.json": JSON.stringify({ scripts: {} }) });
    const { saveState } = await import("@fireback/cli/dist/app-data.js");
    await saveState(appDataDir, { lastOpenedRepoPath: repo.dir });

    const outcome = await runVerification("lint");

    expect(outcome.ranAt).toBe(false);
    if (!outcome.ranAt) {
      expect(outcome.reason.length).toBeGreaterThan(0);
    }
  });
});
