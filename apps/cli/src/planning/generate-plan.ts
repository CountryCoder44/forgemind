import { generateStructuredResponse, StructuredResponseError } from "../structured-output.js";
import type { ChatProvider } from "../types.js";
import { PlanGenerationError } from "./errors.js";
import { TASK_PLAN_JSON_SCHEMA, TaskPlanSchema, type TaskPlan } from "./task-plan-schema.js";

/**
 * Requests a plan matching TaskPlanSchema, validating the response and asking the model to
 * correct itself (with the validation error) on failure, up to `maxAttempts` total tries.
 */
export async function generateTaskPlan(
  client: ChatProvider,
  model: string,
  systemPrompt: string,
  userMessage: string,
  options: { maxAttempts?: number } = {}
): Promise<TaskPlan> {
  try {
    return await generateStructuredResponse(
      client,
      model,
      systemPrompt,
      userMessage,
      TaskPlanSchema,
      TASK_PLAN_JSON_SCHEMA,
      options
    );
  } catch (err) {
    if (err instanceof StructuredResponseError) {
      throw new PlanGenerationError(err.attempts, err.lastRawResponse, err.cause);
    }
    throw err;
  }
}
