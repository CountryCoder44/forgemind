import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

export const PatchSchema = z.object({
  path: z.string().min(1),
  /** Must be an exact, verbatim substring of the file's current content - not a paraphrase. */
  originalExcerpt: z.string().min(1),
  /** What originalExcerpt becomes. May be empty to represent a pure deletion. */
  replacementExcerpt: z.string(),
  explanation: z.string().min(1),
  confidence: z.enum(["high", "medium", "low"])
});
export type Patch = z.infer<typeof PatchSchema>;

export const PatchProposalSchema = z.object({
  summary: z.string().min(1),
  patches: z.array(PatchSchema).min(1)
});
export type PatchProposal = z.infer<typeof PatchProposalSchema>;

/** Flat (non-$ref) JSON Schema for Ollama's structured-outputs `format` field. */
export const PATCH_PROPOSAL_JSON_SCHEMA = zodToJsonSchema(PatchProposalSchema, { $refStrategy: "none" }) as Record<
  string,
  unknown
>;
