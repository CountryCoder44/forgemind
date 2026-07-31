import * as vscode from "vscode";
import type { AskEvent, ExplicitContextInput } from "@fireback/cli/dist/commands/ask-stream.js";
import { streamAsk } from "./services/ask-service.js";
import { buildClient } from "./services/client.js";
import { setAgentStatus, setIdleStatus } from "./status-bar.js";
import { getChatWebviewHtml } from "./webview-html.js";

type WireEvent =
  | { type: "userMessage"; text: string }
  | { type: "context"; items: { path: string; startLine: number; endLine: number; reason: string }[] }
  | { type: "token"; content: string }
  | { type: "done" }
  | { type: "error"; message: string };

function toWireEvent(event: AskEvent): WireEvent {
  if (event.type === "context") {
    return {
      type: "context",
      items: event.items.map((item) => ({
        path: item.path,
        startLine: item.startLine,
        endLine: item.endLine,
        reason: item.reason
      }))
    };
  }
  if (event.type === "token") {
    return { type: "token", content: event.content };
  }
  return { type: "done" };
}

/** The "Repository-aware chat" deliverable - one panel per extension host, revealed/reused across commands. */
export class ChatPanel {
  private static current: ChatPanel | undefined;

  private disposed = false;

  private constructor(private readonly panel: vscode.WebviewPanel) {
    this.panel.webview.html = getChatWebviewHtml(this.panel.webview.cspSource);

    this.panel.onDidDispose(() => {
      this.disposed = true;
      if (ChatPanel.current === this) ChatPanel.current = undefined;
    });

    this.panel.webview.onDidReceiveMessage((message: { type: string; text?: string }) => {
      if (message.type === "ask" && message.text) {
        void this.runAsk(message.text);
      }
    });
  }

  static reveal(): ChatPanel {
    if (ChatPanel.current) {
      ChatPanel.current.panel.reveal();
      return ChatPanel.current;
    }
    const panel = vscode.window.createWebviewPanel("firebackChat", "Fireback Chat", vscode.ViewColumn.Beside, {
      enableScripts: true,
      retainContextWhenHidden: true
    });
    const instance = new ChatPanel(panel);
    ChatPanel.current = instance;
    return instance;
  }

  /** Used by editor-selection commands (e.g. "Explain code") to inject a conversation turn programmatically. */
  async askWithLabel(displayText: string, actualPrompt: string, explicitContext?: ExplicitContextInput[]): Promise<void> {
    await this.panel.webview.postMessage({ type: "userMessage", text: displayText });
    await this.runAsk(actualPrompt, explicitContext);
  }

  private async runAsk(prompt: string, explicitContext?: ExplicitContextInput[]): Promise<void> {
    const repoPath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!repoPath) {
      await this.panel.webview.postMessage({ type: "error", message: "Open a folder first." });
      return;
    }

    setAgentStatus("Thinking...");
    try {
      const { client, config } = await buildClient();
      for await (const event of streamAsk(client, config, prompt, repoPath, explicitContext)) {
        if (this.disposed) return;
        await this.panel.webview.postMessage(toWireEvent(event));
      }
    } catch (err) {
      await this.panel.webview.postMessage({
        type: "error",
        message: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setIdleStatus();
    }
  }
}
