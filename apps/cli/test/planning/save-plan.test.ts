import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { savePlanMarkdown } from "../../src/planning/save-plan.js";

describe("savePlanMarkdown", () => {
  let appDataDir: string;

  beforeEach(async () => {
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-save-plan-test-"));
  });

  afterEach(async () => {
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("writes the markdown under a plans/ subdirectory with a slugified, timestamped filename", async () => {
    const filePath = await savePlanMarkdown(appDataDir, "Add rate limiting to login!", "# Task Plan\n");

    expect(path.dirname(filePath)).toBe(path.join(appDataDir, "plans"));
    expect(path.basename(filePath)).toMatch(/^plan-.*-add-rate-limiting-to-login\.md$/);
    expect(await fs.readFile(filePath, "utf8")).toBe("# Task Plan\n");
  });

  it("produces a valid filename even for a task with no alphanumeric characters", async () => {
    const filePath = await savePlanMarkdown(appDataDir, "???", "content");
    expect(path.basename(filePath)).toMatch(/^plan-.*-plan\.md$/);
  });
});
