import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

export const TaskPlanSchema = z.object({
  summary: z.string().min(1),
  assumptions: z.array(z.string()),
  relevantFiles: z.array(
    z.object({
      path: z.string(),
      reason: z.string()
    })
  ),
  steps: z
    .array(
      z.object({
        id: z.string(),
        description: z.string(),
        files: z.array(z.string()),
        verification: z.array(z.string())
      })
    )
    .min(1),
  risks: z.array(z.string()),
  requiresApproval: z.boolean()
});

export type TaskPlan = z.infer<typeof TaskPlanSchema>;

/**
 * Flat (non-$ref) JSON Schema for Ollama's structured-outputs `format` field. Derived from
 * TaskPlanSchema rather than hand-written, so the two can never drift out of sync.
 */
export const TASK_PLAN_JSON_SCHEMA = zodToJsonSchema(TaskPlanSchema, { $refStrategy: "none" }) as Record<
  string,
  unknown
>;
