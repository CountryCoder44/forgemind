import { describe, expect, it } from "vitest";
import { PATCH_PROPOSAL_JSON_SCHEMA, PatchProposalSchema } from "../../src/patching/patch-schema.js";

const VALID_PROPOSAL = {
  summary: "Add input validation to login.",
  patches: [
    {
      path: "src/auth.ts",
      originalExcerpt: "function login(user) {",
      replacementExcerpt: "function login(user) {\n  if (!user) throw new Error('user required');",
      explanation: "Guard against a missing user argument",
      confidence: "high"
    }
  ]
};

describe("PatchProposalSchema", () => {
  it("accepts a well-formed proposal", () => {
    expect(PatchProposalSchema.parse(VALID_PROPOSAL)).toEqual(VALID_PROPOSAL);
  });

  it("accepts an empty replacementExcerpt (pure deletion)", () => {
    const proposal = {
      ...VALID_PROPOSAL,
      patches: [{ ...VALID_PROPOSAL.patches[0], replacementExcerpt: "" }]
    };
    expect(() => PatchProposalSchema.parse(proposal)).not.toThrow();
  });

  it("rejects a proposal with no patches", () => {
    expect(() => PatchProposalSchema.parse({ ...VALID_PROPOSAL, patches: [] })).toThrow();
  });

  it("rejects an empty originalExcerpt", () => {
    const proposal = { ...VALID_PROPOSAL, patches: [{ ...VALID_PROPOSAL.patches[0], originalExcerpt: "" }] };
    expect(() => PatchProposalSchema.parse(proposal)).toThrow();
  });

  it("rejects an invalid confidence value", () => {
    const proposal = { ...VALID_PROPOSAL, patches: [{ ...VALID_PROPOSAL.patches[0], confidence: "certain" }] };
    expect(() => PatchProposalSchema.parse(proposal)).toThrow();
  });
});

describe("PATCH_PROPOSAL_JSON_SCHEMA", () => {
  it("is a flat (non-$ref) JSON Schema object", () => {
    expect(PATCH_PROPOSAL_JSON_SCHEMA.type).toBe("object");
    expect(PATCH_PROPOSAL_JSON_SCHEMA.$ref).toBeUndefined();
    const properties = PATCH_PROPOSAL_JSON_SCHEMA.properties as Record<string, unknown>;
    expect(Object.keys(properties)).toEqual(["summary", "patches"]);
  });
});
