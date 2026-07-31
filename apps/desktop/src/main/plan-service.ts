import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import type { PlanSummary } from "../shared/ipc-types.js";
import { getCurrentDefaultModel } from "./repository-service.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const planCoreModule = import("@fireback/cli/dist/commands/plan-core.js");

export async function generatePlan(client: OllamaClient, config: FirebackConfig, task: string): Promise<PlanSummary> {
  const { runPlanCore } = await planCoreModule;
  const modelOverride = await getCurrentDefaultModel();
  const result = await runPlanCore(client, config, { task, modelOverride });

  return {
    contextItems: result.contextItems.map((item) => ({
      path: item.path,
      startLine: item.startLine,
      endLine: item.endLine,
      reason: item.reason
    })),
    model: result.model,
    summary: result.plan.summary,
    assumptions: result.plan.assumptions,
    relevantFiles: result.plan.relevantFiles,
    steps: result.plan.steps,
    risks: result.plan.risks,
    requiresApproval: result.plan.requiresApproval,
    savedPath: result.savedPath
  };
}
