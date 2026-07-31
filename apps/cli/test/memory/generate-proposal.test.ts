import { describe, expect, it } from "vitest";
import { generateMemoryProposal } from "../../src/memory/generate-proposal.js";
import { MemoryProposalGenerationError } from "../../src/memory/errors.js";
import { createFakeChatProvider } from "../helpers/fake-chat-provider.js";

const VALID_PROPOSAL_JSON = JSON.stringify({
  category: "coding-conventions",
  text: "Use TypeScript strict mode across the repo.",
  relatedFiles: ["tsconfig.base.json"],
  confidence: "high"
});

describe("generateMemoryProposal", () => {
  it("returns the parsed proposal on a valid response", async () => {
    const provider = createFakeChatProvider([VALID_PROPOSAL_JSON]);
    const proposal = await generateMemoryProposal(provider, "model", "system", "NOTE: always use strict mode");
    expect(proposal.category).toBe("coding-conventions");
    expect(proposal.text).toBe("Use TypeScript strict mode across the repo.");
    expect(proposal.relatedFiles).toEqual(["tsconfig.base.json"]);
    expect(proposal.confidence).toBe("high");
  });

  it("throws MemoryProposalGenerationError after exhausting all attempts", async () => {
    const provider = createFakeChatProvider(["nope", "nope", "nope"]);
    await expect(
      generateMemoryProposal(provider, "model", "system", "NOTE: x", { maxAttempts: 3 })
    ).rejects.toThrow(MemoryProposalGenerationError);
  });
});
