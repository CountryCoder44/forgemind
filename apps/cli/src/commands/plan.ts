import { promises as fs } from "node:fs";
import type { FirebackConfig } from "../config.js";
import type { OllamaClient } from "../ollama-client.js";
import { renderPlanForConsole } from "../planning/index.js";
import { runPlanCore, type PlanCoreInput } from "./plan-core.js";

export interface PlanCommandInput extends PlanCoreInput {
  outPath?: string;
}

export async function runPlanCommand(client: OllamaClient, config: FirebackConfig, input: PlanCommandInput): Promise<void> {
  console.log("Generating plan (this may take a while on local hardware)...\n");
  const result = await runPlanCore(client, config, input);

  console.log("Context used:");
  if (result.contextItems.length === 0) {
    console.log("  (no repository context matched this task; planning from the task description alone)");
  } else {
    for (const item of result.contextItems) {
      console.log(`  - ${item.path}:${item.startLine}-${item.endLine} — ${item.reason}`);
    }
  }
  console.log();

  console.log(renderPlanForConsole(result.plan));
  console.log(`\nPlan saved to: ${result.savedPath}`);

  if (input.outPath) {
    await fs.writeFile(input.outPath, result.markdown, "utf8");
    console.log(`Plan also written to: ${input.outPath}`);
  }
}
