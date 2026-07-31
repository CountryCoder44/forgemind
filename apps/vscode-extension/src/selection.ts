import * as vscode from "vscode";
import { toRelativePosix } from "@fireback/cli/dist/repository/paths.js";
import type { ExplicitContextInput } from "@fireback/cli/dist/commands/ask-stream.js";

export interface SelectionContext {
  repoPath: string;
  context: ExplicitContextInput;
}

/**
 * Reads the active editor's selection (or the whole document, if nothing is selected) as an
 * ExplicitContextInput - the shared shape ask-stream.ts/patch-core.ts use to bypass hybrid
 * retrieval for a caller-pinpointed region. Returns undefined if there's no active editor or no
 * workspace folder to resolve a repo-relative path against.
 */
export function getSelectionContext(): SelectionContext | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return undefined;

  const repoPath = vscode.workspace.getWorkspaceFolder(editor.document.uri)?.uri.fsPath;
  if (!repoPath) return undefined;

  const selection = editor.selection;
  const hasSelection = !selection.isEmpty;
  const startLine = (hasSelection ? selection.start.line : 0) + 1;
  const endLine = (hasSelection ? selection.end.line : Math.max(editor.document.lineCount - 1, 0)) + 1;
  const content = hasSelection ? editor.document.getText(selection) : editor.document.getText();

  return {
    repoPath,
    context: {
      path: toRelativePosix(repoPath, editor.document.uri.fsPath),
      startLine,
      endLine,
      content
    }
  };
}
