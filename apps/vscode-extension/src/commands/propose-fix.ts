import * as vscode from "vscode";
import { buildClient } from "../services/client.js";
import { proposePatch } from "../services/patch-service.js";
import { reviewAndApplyPatches } from "../review-and-apply.js";
import { getSelectionContext } from "../selection.js";
import { setAgentStatus, setErrorStatus, setIdleStatus } from "../status-bar.js";

/** The "Propose Fix for Selected Code" deliverable - patch-core.ts's focusContext, reviewed via QuickPick. */
export async function proposeFix(): Promise<void> {
  const selected = getSelectionContext();
  if (!selected) {
    await vscode.window.showWarningMessage("Fireback: open a file inside a workspace folder and select some code first.");
    return;
  }

  const task = await vscode.window.showInputBox({
    title: "Fireback: Propose Fix",
    prompt: "Describe what should change about the selected code",
    placeHolder: "e.g. Fix the off-by-one error in this loop"
  });
  if (!task) return;

  const { repoPath, context } = selected;

  setAgentStatus("Generating fix...");
  let result;
  try {
    const { client, config } = await buildClient();
    result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Fireback: generating proposed changes..." },
      () => proposePatch(client, config, task, repoPath, [context])
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setErrorStatus("Error");
    await vscode.window.showErrorMessage(`Fireback: failed to generate a fix: ${message}`);
    return;
  }
  setIdleStatus();
  await reviewAndApplyPatches(repoPath, task, result.model, result.summary, result.results);
}
