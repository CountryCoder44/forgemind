import { promises as fs } from "node:fs";
import { getAppDataDir } from "../app-data.js";
import { applyPatchProposal, InvalidPatchProposalFileError, SavedPatchProposalSchema } from "../apply/index.js";
import type { ApprovalPrompt } from "../patching/approval.js";
import { openDatabase } from "../database/index.js";

export interface ApplyCommandInput {
  patchFilePath: string;
  allowDirty: boolean;
  maxChangedFiles?: number;
}

export async function runApplyCommand(input: ApplyCommandInput, prompt: ApprovalPrompt): Promise<void> {
  let raw: string;
  try {
    raw = await fs.readFile(input.patchFilePath, "utf8");
  } catch (err) {
    throw new InvalidPatchProposalFileError(input.patchFilePath, err);
  }

  let proposal;
  try {
    proposal = SavedPatchProposalSchema.parse(JSON.parse(raw));
  } catch (err) {
    throw new InvalidPatchProposalFileError(input.patchFilePath, err);
  }

  const distinctFiles = new Set(proposal.patches.map((p) => p.path));
  console.log(`Patch proposal: ${proposal.summary}`);
  console.log(`Repository: ${proposal.repoPath}`);
  console.log(`Files to change: ${distinctFiles.size} (${proposal.patches.length} patch(es))`);

  const answer = (
    await prompt(
      "This will create an isolated Git worktree, apply the still-valid patches there, and commit locally. " +
        "Your actual working directory will not be touched. Continue? [y/n]: "
    )
  )
    .trim()
    .toLowerCase();
  if (answer !== "y" && answer !== "yes") {
    console.log("Aborted; nothing was done.");
    return;
  }

  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const result = await applyPatchProposal(db, appDataDir, proposal, {
      allowDirty: input.allowDirty,
      maxChangedFiles: input.maxChangedFiles
    });

    if (result.discardedEmpty) {
      console.log(
        "\nNone of the patches were still valid against the current repository state; nothing was applied, " +
          "and the temporary worktree was already cleaned up."
      );
      for (const skip of result.skipped) {
        console.log(`  - ${skip.patch.path}: ${skip.reason}`);
      }
      return;
    }

    console.log(`\nApplied ${result.appliedPaths.length} file(s):`);
    for (const p of result.appliedPaths) console.log(`  - ${p}`);

    if (result.skipped.length > 0) {
      console.log(`\nSkipped ${result.skipped.length} patch(es) (no longer valid at apply time):`);
      for (const skip of result.skipped) console.log(`  - ${skip.patch.path}: ${skip.reason}`);
    }

    if (result.parseWarnings.length > 0) {
      console.log(`\nWarning: ${result.parseWarnings.length} file(s) have syntax errors after applying:`);
      for (const w of result.parseWarnings) console.log(`  - ${w.path}`);
    }

    console.log(`\nFinal diff:\n${result.finalDiff ?? "(none)"}`);
    console.log(`\nCommitted to branch "${result.branchName}" in an isolated worktree at:\n  ${result.worktreePath}`);
    console.log("Your actual working directory has not been touched.");
    console.log(`Session id: ${result.sessionId}`);
    console.log(
      `To bring these changes into your repo: review the worktree, then from your repo run "git merge ${result.branchName}".`
    );
    console.log(`To discard this attempt entirely: fireback discard ${result.sessionId}`);
  } finally {
    db.close();
  }
}
