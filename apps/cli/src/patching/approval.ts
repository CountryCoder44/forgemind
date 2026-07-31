import type { PatchValidationResult } from "./validate-patch.js";

/** Asks `question`, returns the raw answer. Injected so tests can script input instead of using real stdin. */
export type ApprovalPrompt = (question: string) => Promise<string>;

export interface ApprovalOutcome {
  approved: PatchValidationResult[];
  rejected: PatchValidationResult[];
  /** True if the user quit early - any patches not yet reviewed are excluded from both lists. */
  quit: boolean;
}

/** Walks the user through each valid patch one at a time: approve, reject, or quit immediately. */
export async function runApprovalLoop(
  validResults: PatchValidationResult[],
  prompt: ApprovalPrompt
): Promise<ApprovalOutcome> {
  const approved: PatchValidationResult[] = [];
  const rejected: PatchValidationResult[] = [];

  for (const result of validResults) {
    const answer = (await prompt(`Approve this patch to ${result.patch.path}? [y/n/q]: `)).trim().toLowerCase();

    if (answer === "q" || answer === "quit") {
      return { approved, rejected, quit: true };
    }
    if (answer === "y" || answer === "yes") {
      approved.push(result);
    } else {
      rejected.push(result);
    }
  }

  return { approved, rejected, quit: false };
}
