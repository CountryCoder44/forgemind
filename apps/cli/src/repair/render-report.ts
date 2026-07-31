import { extractErrorExcerpt } from "./extract-error.js";
import type { RepairLoopResult, RepairStopReason } from "./types.js";

const STOP_REASON_TEXT: Record<RepairStopReason, string> = {
  resolved: "resolved",
  "max-attempts": "stopped after reaching the maximum number of repair attempts",
  "max-duration": "stopped: exceeded the maximum repair task duration",
  "too-many-files": "stopped: a repair attempt proposed changes to too many files"
};

export function renderRepairReportForConsole(result: RepairLoopResult, verificationKind: string): string {
  const lines: string[] = [];

  lines.push(
    result.resolved
      ? `RESOLVED after ${result.attempts.length} repair attempt(s).`
      : `NOT RESOLVED - ${STOP_REASON_TEXT[result.stopReason]}.`
  );
  lines.push("");

  for (const attempt of result.attempts) {
    lines.push(`Attempt ${attempt.attempt}:`);
    if (attempt.proposal) {
      lines.push(`  Proposal: ${attempt.proposal.summary}`);
    }
    if (attempt.tooManyFiles) {
      lines.push("  Skipped: proposal touched too many files.");
    } else if (attempt.applyResult) {
      lines.push(`  Applied: ${attempt.applyResult.appliedPaths.join(", ") || "(none)"}`);
      if (attempt.applyResult.skipped.length > 0) {
        lines.push(
          `  Skipped patches: ${attempt.applyResult.skipped.map((s) => `${s.patch.path} (${s.reason})`).join("; ")}`
        );
      }
    }
    if (attempt.followUpVerification) {
      lines.push(`  Re-check: ${attempt.followUpVerification.exitCode === 0 ? "passed" : "still failing"}`);
    }
    lines.push("");
  }

  lines.push(
    `Final check ("${verificationKind}"): ${result.finalVerification.exitCode === 0 ? "PASSED" : "FAILED"} ` +
      `(exit code ${result.finalVerification.exitCode ?? "null"})`
  );
  if (result.finalVerification.exitCode !== 0) {
    lines.push("", "Final error output:", extractErrorExcerpt(result.finalVerification, 2000));
  }

  return lines.join("\n");
}
