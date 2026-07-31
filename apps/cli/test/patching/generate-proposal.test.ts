import { describe, expect, it } from "vitest";
import { PatchProposalGenerationError } from "../../src/patching/errors.js";
import { generatePatchProposal } from "../../src/patching/generate-proposal.js";
import { createFakeChatProvider } from "../helpers/fake-chat-provider.js";

const VALID_PROPOSAL_JSON = JSON.stringify({
  summary: "Add a guard clause.",
  patches: [
    {
      path: "src/auth.ts",
      originalExcerpt: "return true;",
      replacementExcerpt: "return validateSession(user);",
      explanation: "Validate instead of always succeeding",
      confidence: "high"
    }
  ]
});

describe("generatePatchProposal", () => {
  it("returns the parsed proposal on a valid response", async () => {
    const provider = createFakeChatProvider([VALID_PROPOSAL_JSON]);
    const proposal = await generatePatchProposal(provider, "model", "system", "user task");
    expect(proposal.summary).toBe("Add a guard clause.");
    expect(proposal.patches).toHaveLength(1);
  });

  it("throws PatchProposalGenerationError after exhausting all attempts", async () => {
    const provider = createFakeChatProvider(["nope", "nope", "nope"]);
    await expect(
      generatePatchProposal(provider, "model", "system", "user task", { maxAttempts: 3 })
    ).rejects.toThrow(PatchProposalGenerationError);
  });
});
