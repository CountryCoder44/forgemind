import { generateStructuredResponse, StructuredResponseError } from "../structured-output.js";
import type { ChatProvider } from "../types.js";
import { MemoryProposalGenerationError } from "./errors.js";
import { MEMORY_PROPOSAL_JSON_SCHEMA, MemoryProposalSchema, type MemoryProposal } from "./proposal-schema.js";

export async function generateMemoryProposal(
  client: ChatProvider,
  model: string,
  systemPrompt: string,
  userMessage: string,
  options: { maxAttempts?: number } = {}
): Promise<MemoryProposal> {
  try {
    return await generateStructuredResponse(
      client,
      model,
      systemPrompt,
      userMessage,
      MemoryProposalSchema,
      MEMORY_PROPOSAL_JSON_SCHEMA,
      options
    );
  } catch (err) {
    if (err instanceof StructuredResponseError) {
      throw new MemoryProposalGenerationError(err.attempts, err.lastRawResponse, err.cause);
    }
    throw err;
  }
}
