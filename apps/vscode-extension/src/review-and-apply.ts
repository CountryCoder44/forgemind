import * as vscode from "vscode";
import type { PatchValidationResult } from "@fireback/cli/dist/patching/index.js";
import { openDiff } from "./diff-provider.js";
import { applyApprovedPatches, type ApprovedPatchInput } from "./services/apply-service.js";

interface PatchQuickPickItem extends vscode.QuickPickItem {
  result: PatchValidationResult & { diff: string };
}

const viewDiffButton: vscode.QuickInputButton = {
  iconPath: new vscode.ThemeIcon("diff"),
  tooltip: "View diff"
};

/**
 * The shared "review proposed changes, pick which to keep, apply them" flow used by Propose Fix,
 * Generate Tests, and Send Task to Local Agent - a QuickPick stands in for desktop's PatchReviewPanel,
 * with per-item diff buttons opening VS Code's native diff editor via diff-provider.ts.
 */
export async function reviewAndApplyPatches(
  repoPath: string,
  task: string,
  model: string,
  summary: string,
  results: PatchValidationResult[]
): Promise<void> {
  const valid = results.filter(
    (r): r is PatchValidationResult & { diff: string } => r.status === "valid" && r.diff !== undefined
  );
  const invalid = results.filter((r) => r.status !== "valid");

  if (valid.length === 0) {
    if (invalid.length > 0) {
      const reasons = invalid.map((r) => `${r.patch.path}: ${r.reason ?? r.status}`).join("\n");
      await vscode.window.showWarningMessage(
        `Fireback couldn't produce any applicable changes. ${invalid.length} patch(es) were rejected:\n${reasons}`
      );
    } else {
      await vscode.window.showWarningMessage("Fireback didn't propose any changes for this task.");
    }
    return;
  }

  const items: PatchQuickPickItem[] = valid.map((result) => ({
    label: result.patch.path,
    description: result.patch.confidence,
    detail: result.patch.explanation,
    picked: true,
    buttons: [viewDiffButton],
    result
  }));

  const quickPick = vscode.window.createQuickPick<PatchQuickPickItem>();
  quickPick.title = `Review ${valid.length} proposed change${valid.length === 1 ? "" : "s"}`;
  quickPick.placeholder = "Select changes to apply, or click the diff icon to preview each one";
  quickPick.canSelectMany = true;
  quickPick.items = items;
  quickPick.selectedItems = items;

  const selected = await new Promise<PatchQuickPickItem[] | undefined>((resolve) => {
    let settled = false;
    quickPick.onDidTriggerItemButton((e) => {
      void openDiff(e.item.result.patch.path, e.item.result.patch.originalExcerpt, e.item.result.patch.replacementExcerpt);
    });
    quickPick.onDidAccept(() => {
      settled = true;
      resolve([...quickPick.selectedItems]);
      quickPick.hide();
    });
    quickPick.onDidHide(() => {
      if (!settled) resolve(undefined);
      quickPick.dispose();
    });
    quickPick.show();
  });

  if (!selected || selected.length === 0) return;

  const patches: ApprovedPatchInput[] = selected.map((item) => ({
    path: item.result.patch.path,
    originalExcerpt: item.result.patch.originalExcerpt,
    replacementExcerpt: item.result.patch.replacementExcerpt,
    explanation: item.result.patch.explanation,
    confidence: item.result.patch.confidence,
    diff: item.result.diff
  }));

  try {
    const outcome = await applyApprovedPatches(repoPath, task, model, summary, patches);
    if (outcome.discardedEmpty) {
      await vscode.window.showWarningMessage(
        "All selected patches were stale by the time they were applied - no changes were made."
      );
      return;
    }
    const base = `Applied ${outcome.appliedPaths.length} change(s) on branch "${outcome.branchName}" in a new worktree at ${outcome.worktreePath}.`;
    if (outcome.skippedPaths.length > 0) {
      await vscode.window.showInformationMessage(
        `${base} ${outcome.skippedPaths.length} patch(es) were skipped (stale or ambiguous by apply time).`
      );
    } else {
      await vscode.window.showInformationMessage(base);
    }
  } catch (err) {
    await vscode.window.showErrorMessage(`Failed to apply changes: ${err instanceof Error ? err.message : String(err)}`);
  }
}
