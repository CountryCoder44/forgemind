import { describe, expect, it } from "vitest";
import { runApprovalLoop } from "../../src/patching/approval.js";
import type { PatchValidationResult } from "../../src/patching/validate-patch.js";

function makeResult(path: string): PatchValidationResult {
  return {
    patch: {
      path,
      originalExcerpt: "old",
      replacementExcerpt: "new",
      explanation: "because",
      confidence: "high"
    },
    status: "valid",
    diff: `diff for ${path}`,
    newContent: "new content"
  };
}

function scriptedPrompt(answers: string[]): (question: string) => Promise<string> {
  let index = 0;
  return async () => {
    const answer = answers[index] ?? "n";
    index += 1;
    return answer;
  };
}

describe("runApprovalLoop", () => {
  it("approves every patch the user answers yes to", async () => {
    const results = [makeResult("a.ts"), makeResult("b.ts")];
    const outcome = await runApprovalLoop(results, scriptedPrompt(["y", "yes"]));
    expect(outcome.approved.map((r) => r.patch.path)).toEqual(["a.ts", "b.ts"]);
    expect(outcome.rejected).toEqual([]);
    expect(outcome.quit).toBe(false);
  });

  it("rejects patches the user answers no (or anything else) to", async () => {
    const results = [makeResult("a.ts"), makeResult("b.ts")];
    const outcome = await runApprovalLoop(results, scriptedPrompt(["n", "whatever"]));
    expect(outcome.approved).toEqual([]);
    expect(outcome.rejected.map((r) => r.patch.path)).toEqual(["a.ts", "b.ts"]);
  });

  it("stops immediately on quit, leaving remaining patches unreviewed", async () => {
    const results = [makeResult("a.ts"), makeResult("b.ts"), makeResult("c.ts")];
    const outcome = await runApprovalLoop(results, scriptedPrompt(["y", "q"]));
    expect(outcome.approved.map((r) => r.patch.path)).toEqual(["a.ts"]);
    expect(outcome.rejected).toEqual([]);
    expect(outcome.quit).toBe(true);
  });

  it("returns empty results for an empty input list without prompting", async () => {
    let calls = 0;
    const outcome = await runApprovalLoop([], async () => {
      calls += 1;
      return "y";
    });
    expect(outcome).toEqual({ approved: [], rejected: [], quit: false });
    expect(calls).toBe(0);
  });
});
