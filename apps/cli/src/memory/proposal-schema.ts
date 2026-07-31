import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { MEMORY_CATEGORIES } from "../database/memories.js";

export const MemoryProposalSchema = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  text: z.string().min(1),
  // No .default([]) here: mixing .default() with structured-output.ts's `z.ZodType<T>`-generic
  // helper conflates Zod's Input/Output types and widens T's relatedFiles to `string[] | undefined`.
  // The system prompt already instructs the model to always include this field (empty if none),
  // and an omission simply triggers the existing validate/retry loop, same as any other required field.
  relatedFiles: z.array(z.string()),
  confidence: z.enum(["high", "medium", "low"]).optional()
});
export type MemoryProposal = z.infer<typeof MemoryProposalSchema>;

/** Flat (non-$ref) JSON Schema for Ollama's structured-outputs `format` field. */
export const MEMORY_PROPOSAL_JSON_SCHEMA = zodToJsonSchema(MemoryProposalSchema, { $refStrategy: "none" }) as Record<
  string,
  unknown
>;
