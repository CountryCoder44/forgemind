import { promises as fs } from "node:fs";
import path from "node:path";
import { timestampForFilename } from "../slug.js";
import type { RepairLoopResult } from "./types.js";

export interface SavedRepairReport {
  sessionId: number;
  repoPath: string;
  worktreePath: string;
  verificationKind: string;
  model: string;
  generatedAt: string;
  resolved: boolean;
  stopReason: RepairLoopResult["stopReason"];
  attempts: {
    attempt: number;
    summary?: string;
    appliedPaths: string[];
    passed: boolean | null;
  }[];
  finalExitCode: number | null;
  finalErrorExcerpt?: string;
}

export function buildSavedRepairReport(
  sessionId: number,
  repoPath: string,
  worktreePath: string,
  verificationKind: string,
  model: string,
  result: RepairLoopResult,
  finalErrorExcerpt: string | undefined
): SavedRepairReport {
  return {
    sessionId,
    repoPath,
    worktreePath,
    verificationKind,
    model,
    generatedAt: new Date().toISOString(),
    resolved: result.resolved,
    stopReason: result.stopReason,
    attempts: result.attempts.map((attempt) => ({
      attempt: attempt.attempt,
      summary: attempt.proposal?.summary,
      appliedPaths: attempt.applyResult?.appliedPaths ?? [],
      passed: attempt.followUpVerification ? attempt.followUpVerification.exitCode === 0 : null
    })),
    finalExitCode: result.finalVerification.exitCode,
    finalErrorExcerpt
  };
}

export async function saveRepairReport(appDataDir: string, report: SavedRepairReport): Promise<string> {
  const repairsDir = path.join(appDataDir, "repairs");
  await fs.mkdir(repairsDir, { recursive: true });
  const fileName = `repair-${timestampForFilename(new Date())}-session-${report.sessionId}.json`;
  const filePath = path.join(repairsDir, fileName);
  await fs.writeFile(filePath, JSON.stringify(report, null, 2), "utf8");
  return filePath;
}
