import type { FirebackConfig } from "../config.js";
import type { OllamaClient } from "../ollama-client.js";
import { type ApprovalPrompt, renderProposalSummaryForConsole, runApprovalLoop, savePatchProposal } from "../patching/index.js";
import { runPatchCore, type PatchCoreInput } from "./patch-core.js";
import { getAppDataDir } from "../app-data.js";

export type PatchCommandInput = PatchCoreInput;

export async function runPatchCommand(
  client: OllamaClient,
  config: FirebackConfig,
  input: PatchCommandInput,
  prompt: ApprovalPrompt
): Promise<void> {
  console.log("Generating patch proposal...\n");
  const core = await runPatchCore(client, config, input);

  console.log("Context used:");
  if (core.contextItems.length === 0) {
    console.log("  (no repository context matched this task; proposing from the task description alone)");
  } else {
    for (const item of core.contextItems) {
      console.log(`  - ${item.path}:${item.startLine}-${item.endLine} — ${item.reason}`);
    }
  }
  console.log();

  console.log(renderProposalSummaryForConsole(core.summary, core.results));

  const validResults = core.results.filter((r) => r.status === "valid");
  if (validResults.length === 0) {
    console.log("No valid patches were produced; nothing to approve.");
    return;
  }

  const outcome = await runApprovalLoop(validResults, prompt);
  console.log(
    `\n${outcome.approved.length} patch(es) approved, ${outcome.rejected.length} rejected${outcome.quit ? " (stopped early)" : ""}.`
  );

  if (outcome.approved.length > 0) {
    const savedPath = await savePatchProposal(getAppDataDir(), {
      task: input.task,
      repoPath: core.repoPath,
      model: core.model,
      generatedAt: new Date().toISOString(),
      summary: core.summary,
      patches: outcome.approved.map((r) => ({
        path: r.patch.path,
        originalExcerpt: r.patch.originalExcerpt,
        replacementExcerpt: r.patch.replacementExcerpt,
        explanation: r.patch.explanation,
        confidence: r.patch.confidence,
        diff: r.diff ?? ""
      }))
    });
    console.log(`Approved patches saved to: ${savedPath}`);
    console.log(`Run "fireback apply ${savedPath}" to apply these patches inside an isolated worktree.`);
    console.log("Your repository itself is not touched by this command.");
  } else {
    console.log("No patches approved; nothing saved.");
  }
}
