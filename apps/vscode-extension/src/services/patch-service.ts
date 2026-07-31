import type { ExplicitContextInput, PatchCoreResult } from "@fireback/cli/dist/commands/patch-core.js";
import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";

const patchCoreModule = import("@fireback/cli/dist/commands/patch-core.js");

export async function proposePatch(
  client: OllamaClient,
  config: FirebackConfig,
  task: string,
  repoOverride: string,
  focusContext?: ExplicitContextInput[]
): Promise<PatchCoreResult> {
  const { runPatchCore } = await patchCoreModule;
  return runPatchCore(client, config, { task, repoOverride, focusContext });
}
