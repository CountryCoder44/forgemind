import * as vscode from "vscode";
import { ChatPanel } from "./chat-panel.js";
import { explainCode } from "./commands/explain-code.js";
import { generateTests } from "./commands/generate-tests.js";
import { proposeFix } from "./commands/propose-fix.js";
import { sendTaskToAgent } from "./commands/send-to-agent.js";
import { registerDiffContentProvider } from "./diff-provider.js";
import { createStatusBarItem } from "./status-bar.js";

export function activate(context: vscode.ExtensionContext): void {
  createStatusBarItem(context);
  registerDiffContentProvider(context);

  context.subscriptions.push(
    vscode.commands.registerCommand("fireback.openChat", () => {
      ChatPanel.reveal();
    }),
    vscode.commands.registerCommand("fireback.explainCode", () => {
      void explainCode();
    }),
    vscode.commands.registerCommand("fireback.proposeFix", () => {
      void proposeFix();
    }),
    vscode.commands.registerCommand("fireback.generateTests", () => {
      void generateTests();
    }),
    vscode.commands.registerCommand("fireback.sendTaskToAgent", () => {
      void sendTaskToAgent();
    })
  );
}

export function deactivate(): void {
  // Nothing to clean up beyond what's already registered in context.subscriptions.
}
