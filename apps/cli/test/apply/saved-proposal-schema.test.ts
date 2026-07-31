import { describe, expect, it } from "vitest";
import { SavedPatchProposalSchema } from "../../src/apply/saved-proposal-schema.js";

const VALID = {
  task: "Fix login",
  repoPath: "C:\\Projects\\ChromiTap",
  model: "qwen2.5-coder:7b",
  generatedAt: "2026-07-29T00:00:00.000Z",
  summary: "Validate the session",
  patches: [
    {
      path: "src/auth.ts",
      originalExcerpt: "return true;",
      replacementExcerpt: "return validateSession(user);",
      explanation: "why",
      confidence: "high",
      diff: "--- a\n+++ b"
    }
  ]
};

describe("SavedPatchProposalSchema", () => {
  it("accepts a well-formed saved proposal", () => {
    expect(SavedPatchProposalSchema.parse(VALID)).toEqual(VALID);
  });

  it("rejects a proposal with no patches", () => {
    expect(() => SavedPatchProposalSchema.parse({ ...VALID, patches: [] })).toThrow();
  });

  it("rejects a patch with an invalid confidence value", () => {
    const invalid = { ...VALID, patches: [{ ...VALID.patches[0], confidence: "certain" }] };
    expect(() => SavedPatchProposalSchema.parse(invalid)).toThrow();
  });

  it("rejects malformed JSON shapes entirely", () => {
    expect(() => SavedPatchProposalSchema.parse({ not: "a proposal" })).toThrow();
  });
});
