import * as vscode from "vscode";
import { ChatPanel } from "../chat-panel.js";
import { getSelectionContext } from "../selection.js";

/** The "Explain Selected Code" deliverable - routes the selection into the chat panel as a labeled turn. */
export async function explainCode(): Promise<void> {
  const selected = getSelectionContext();
  if (!selected) {
    await vscode.window.showWarningMessage("Fireback: open a file inside a workspace folder and select some code first.");
    return;
  }

  const { context } = selected;
  const displayText = `Explain the selected code in ${context.path}:${context.startLine}-${context.endLine}`;
  await ChatPanel.reveal().askWithLabel(displayText, "Explain what this code does, in plain language.", [context]);
}
