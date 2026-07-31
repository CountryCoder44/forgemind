import { generateStructuredResponse, StructuredResponseError } from "../structured-output.js";
import type { ChatProvider } from "../types.js";
import { PatchProposalGenerationError } from "./errors.js";
import { PATCH_PROPOSAL_JSON_SCHEMA, PatchProposalSchema, type PatchProposal } from "./patch-schema.js";

export async function generatePatchProposal(
  client: ChatProvider,
  model: string,
  systemPrompt: string,
  userMessage: string,
  options: { maxAttempts?: number } = {}
): Promise<PatchProposal> {
  try {
    return await generateStructuredResponse(
      client,
      model,
      systemPrompt,
      userMessage,
      PatchProposalSchema,
      PATCH_PROPOSAL_JSON_SCHEMA,
      options
    );
  } catch (err) {
    if (err instanceof StructuredResponseError) {
      throw new PatchProposalGenerationError(err.attempts, err.lastRawResponse, err.cause);
    }
    throw err;
  }
}
