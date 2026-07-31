import * as vscode from "vscode";
import { buildClient } from "../services/client.js";
import { proposePatch } from "../services/patch-service.js";
import { reviewAndApplyPatches } from "../review-and-apply.js";
import { getSelectionContext } from "../selection.js";
import { setAgentStatus, setErrorStatus, setIdleStatus } from "../status-bar.js";

/**
 * The "Generate Tests for Selected Code" deliverable - same flow as Propose Fix but with a
 * pre-filled task instead of prompting, since the intent is always "add coverage for this".
 *
 * Note: the patch pipeline can only replace existing content in existing files (validatePatch
 * requires an exact, non-empty originalExcerpt match) - it cannot create a brand-new test file.
 * If the selected code has no existing test file for the model to extend, this will simply
 * surface as "no valid patches", the same as any other unfulfillable patch task.
 */
export async function generateTests(): Promise<void> {
  const selected = getSelectionContext();
  if (!selected) {
    await vscode.window.showWarningMessage("Fireback: open a file inside a workspace folder and select some code first.");
    return;
  }

  const { repoPath, context } = selected;
  const task = `Add test coverage for the selected code in ${context.path} (lines ${context.startLine}-${context.endLine}). Extend an existing test file if one already covers this file; add missing edge cases.`;

  setAgentStatus("Generating tests...");
  let result;
  try {
    const { client, config } = await buildClient();
    result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Fireback: generating test proposal..." },
      () => proposePatch(client, config, task, repoPath, [context])
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setErrorStatus("Error");
    await vscode.window.showErrorMessage(`Fireback: failed to generate tests: ${message}`);
    return;
  }
  setIdleStatus();
  await reviewAndApplyPatches(repoPath, task, result.model, result.summary, result.results);
}
