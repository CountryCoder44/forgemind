import * as vscode from "vscode";
import { buildClient } from "../services/client.js";
import { proposePatch } from "../services/patch-service.js";
import { reviewAndApplyPatches } from "../review-and-apply.js";
import { setAgentStatus, setErrorStatus, setIdleStatus } from "../status-bar.js";

/**
 * The "Send Task to Local Agent" deliverable - a free-form task with no editor selection required,
 * relying entirely on hybrid context retrieval (no focusContext) since there's nothing pinpointed.
 */
export async function sendTaskToAgent(): Promise<void> {
  const repoPath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!repoPath) {
    await vscode.window.showWarningMessage("Fireback: open a workspace folder first.");
    return;
  }

  const task = await vscode.window.showInputBox({
    title: "Fireback: Send Task to Local Agent",
    prompt: "Describe the change you want made across the repository",
    placeHolder: "e.g. Add input validation to the signup form handler"
  });
  if (!task) return;

  setAgentStatus("Working on task...");
  let result;
  try {
    const { client, config } = await buildClient();
    result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "Fireback: working on task..." },
      () => proposePatch(client, config, task, repoPath)
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setErrorStatus("Error");
    await vscode.window.showErrorMessage(`Fireback: failed to complete the task: ${message}`);
    return;
  }
  setIdleStatus();
  await reviewAndApplyPatches(repoPath, task, result.model, result.summary, result.results);
}
