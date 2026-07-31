import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import type { PatchProposalSummary } from "../shared/ipc-types.js";
import { getCurrentDefaultModel } from "./repository-service.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const patchCoreModule = import("@fireback/cli/dist/commands/patch-core.js");

export async function proposePatch(client: OllamaClient, config: FirebackConfig, task: string): Promise<PatchProposalSummary> {
  const { runPatchCore } = await patchCoreModule;
  const modelOverride = await getCurrentDefaultModel();
  const core = await runPatchCore(client, config, { task, modelOverride });

  return {
    contextItems: core.contextItems.map((item) => ({
      path: item.path,
      startLine: item.startLine,
      endLine: item.endLine,
      reason: item.reason
    })),
    repoPath: core.repoPath,
    model: core.model,
    summary: core.summary,
    patches: core.results.map((result) => ({
      path: result.patch.path,
      status: result.status,
      reason: result.reason,
      diff: result.diff,
      originalExcerpt: result.patch.originalExcerpt,
      replacementExcerpt: result.patch.replacementExcerpt,
      explanation: result.patch.explanation,
      confidence: result.patch.confidence
    }))
  };
}
