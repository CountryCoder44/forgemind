import * as vscode from "vscode";

let statusBarItem: vscode.StatusBarItem | undefined;

/** The "Display local-agent status" deliverable - a persistent indicator of what Fireback is doing right now. */
export function createStatusBarItem(context: vscode.ExtensionContext): vscode.StatusBarItem {
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBarItem.command = "fireback.openChat";
  setIdleStatus();
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);
  return statusBarItem;
}

export function setAgentStatus(text: string, icon = "sync~spin"): void {
  if (!statusBarItem) return;
  statusBarItem.text = `$(${icon}) Fireback: ${text}`;
}

export function setIdleStatus(): void {
  setAgentStatus("Idle", "circle-outline");
}

export function setErrorStatus(text: string): void {
  setAgentStatus(text, "error");
}
