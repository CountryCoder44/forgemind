import * as vscode from "vscode";

export const FIREBACK_DIFF_SCHEME = "fireback-diff";

const contentStore = new Map<string, string>();
let counter = 0;

class FirebackDiffContentProvider implements vscode.TextDocumentContentProvider {
  provideTextDocumentContent(uri: vscode.Uri): string {
    return contentStore.get(uri.toString()) ?? "";
  }
}

/** The "Open diff" deliverable's backing content provider - registers the fireback-diff: scheme. */
export function registerDiffContentProvider(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(FIREBACK_DIFF_SCHEME, new FirebackDiffContentProvider())
  );
}

/**
 * Opens VS Code's native diff editor comparing original vs. proposed content for a not-yet-applied
 * patch, without writing any real file - two in-memory virtual documents under a custom scheme.
 */
export async function openDiff(relativePath: string, originalContent: string, proposedContent: string): Promise<void> {
  counter += 1;
  const id = counter;
  const originalUri = vscode.Uri.parse(`${FIREBACK_DIFF_SCHEME}:/original-${id}/${relativePath}`);
  const proposedUri = vscode.Uri.parse(`${FIREBACK_DIFF_SCHEME}:/proposed-${id}/${relativePath}`);
  contentStore.set(originalUri.toString(), originalContent);
  contentStore.set(proposedUri.toString(), proposedContent);
  await vscode.commands.executeCommand("vscode.diff", originalUri, proposedUri, `Fireback: ${relativePath} (proposed)`);
}
