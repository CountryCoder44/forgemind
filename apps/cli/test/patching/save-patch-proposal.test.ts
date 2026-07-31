import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { savePatchProposal, type SavedPatchProposal } from "../../src/patching/save-patch-proposal.js";

describe("savePatchProposal", () => {
  let appDataDir: string;

  beforeEach(async () => {
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-save-patch-test-"));
  });

  afterEach(async () => {
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("writes JSON under a patches/ subdirectory with a slugified, timestamped filename", async () => {
    const record: SavedPatchProposal = {
      task: "Add input validation!",
      repoPath: "C:\\Projects\\ChromiTap",
      model: "qwen2.5-coder:7b",
      generatedAt: "2026-07-29T00:00:00.000Z",
      summary: "Add a guard clause",
      patches: [
        {
          path: "src/auth.ts",
          originalExcerpt: "old",
          replacementExcerpt: "new",
          explanation: "why",
          confidence: "high",
          diff: "--- a\n+++ b"
        }
      ]
    };

    const filePath = await savePatchProposal(appDataDir, record);
    expect(path.dirname(filePath)).toBe(path.join(appDataDir, "patches"));
    expect(path.basename(filePath)).toMatch(/^patch-.*-add-input-validation\.json$/);

    const saved = JSON.parse(await fs.readFile(filePath, "utf8"));
    expect(saved).toEqual(record);
  });
});
