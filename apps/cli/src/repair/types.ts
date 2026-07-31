import type { ApplyToWorktreeResult } from "../apply/apply-to-worktree.js";
import type { PatchProposal } from "../patching/patch-schema.js";
import type { CommandResult } from "../sandbox/types.js";

export type RepairStopReason = "resolved" | "max-attempts" | "max-duration" | "too-many-files";

export interface RepairAttempt {
  attempt: number;
  /** The failing check that prompted this attempt. */
  triggeringVerification: CommandResult;
  proposal?: PatchProposal;
  applyResult?: ApplyToWorktreeResult;
  tooManyFiles?: boolean;
  /** Set only if this attempt actually committed something (i.e. applyResult had ≥1 applied path). */
  commitSha?: string;
  /** The re-check run after this attempt's fix was applied - absent if nothing was applied. */
  followUpVerification?: CommandResult;
}

export interface RepairLoopResult {
  resolved: boolean;
  stopReason: RepairStopReason;
  attempts: RepairAttempt[];
  finalVerification: CommandResult;
}
