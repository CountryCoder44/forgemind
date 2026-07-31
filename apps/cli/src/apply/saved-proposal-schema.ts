import { z } from "zod";

export const SavedPatchSchema = z.object({
  path: z.string().min(1),
  originalExcerpt: z.string().min(1),
  replacementExcerpt: z.string(),
  explanation: z.string(),
  confidence: z.enum(["high", "medium", "low"]),
  diff: z.string()
});

export const SavedPatchProposalSchema = z.object({
  task: z.string(),
  repoPath: z.string().min(1),
  model: z.string(),
  generatedAt: z.string(),
  summary: z.string(),
  patches: z.array(SavedPatchSchema).min(1)
});

export type SavedPatchProposalFile = z.infer<typeof SavedPatchProposalSchema>;
