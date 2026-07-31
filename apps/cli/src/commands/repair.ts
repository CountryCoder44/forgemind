import { getAppDataDir } from "../app-data.js";
import { ApplySessionNotFoundError } from "../apply/errors.js";
import { appendAuditEntry } from "../audit-log.js";
import type { FirebackConfig } from "../config.js";
import type { SemanticSearchOptions } from "../context/select-context.js";
import {
  getApplySession,
  getProjectByRootPath,
  listMemoriesForProject,
  openDatabase,
  recordSessionRepair
} from "../database/index.js";
import type { OllamaClient } from "../ollama-client.js";
import type { ApprovalPrompt } from "../patching/approval.js";
import {
  buildSavedRepairReport,
  extractErrorExcerpt,
  renderRepairReportForConsole,
  runRepairLoop,
  saveRepairReport
} from "../repair/index.js";
import { openRepository } from "../repository/open-repository.js";
import { resolveModel } from "../resolve-model.js";
import type { VerificationKind } from "../sandbox/package-scripts.js";

export interface RepairCommandInput {
  sessionId: number;
  verificationKind: VerificationKind;
  modelOverride?: string;
  maxAttempts?: number;
}

export class RepairSessionDiscardedError extends Error {
  constructor(public readonly sessionId: number) {
    super(`Apply session ${sessionId} was already discarded; there is no worktree left to repair.`);
    this.name = "RepairSessionDiscardedError";
  }
}

export async function runRepairCommand(
  client: OllamaClient,
  config: FirebackConfig,
  input: RepairCommandInput,
  prompt: ApprovalPrompt,
  signal: AbortSignal
): Promise<void> {
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const session = getApplySession(db, input.sessionId);
    if (!session) {
      throw new ApplySessionNotFoundError(input.sessionId);
    }
    if (session.status === "discarded") {
      throw new RepairSessionDiscardedError(input.sessionId);
    }

    const worktreeHandle = await openRepository(session.worktreePath);
    const model = await resolveModel(client, config, input.modelOverride);
    const maxAttempts = input.maxAttempts ?? 3;

    const answer = (
      await prompt(
        `About to run "${input.verificationKind}" inside session ${input.sessionId}'s worktree, and if it fails, ` +
          `attempt up to ${maxAttempts} automatic repair(s) there (never touching your real repository). ` +
          "Continue? [y/n]: "
      )
    )
      .trim()
      .toLowerCase();
    if (answer !== "y" && answer !== "yes") {
      console.log("Aborted; nothing was run.");
      return;
    }

    // Project memory and embeddings are both looked up against the *original* repo, not this
    // disposable worktree - the worktree's baseline content is identical to what was indexed, so
    // both stay meaningful; actual file content always comes from the worktree itself.
    const project = getProjectByRootPath(db, session.repoPath);

    let semantic: SemanticSearchOptions | undefined;
    if (config.ollama.embeddingModel && project) {
      semantic = {
        db,
        projectId: project.id,
        embeddingProvider: client,
        embeddingModel: config.ollama.embeddingModel
      };
    }

    const memories = project ? listMemoriesForProject(db, project.id) : [];

    console.log(`Running "${input.verificationKind}" ...`);
    const result = await runRepairLoop(client, model, worktreeHandle, input.verificationKind, {
      maxAttempts,
      semantic,
      memories,
      verification: {
        timeoutMs: config.commands.timeoutMs,
        maxOutputBytes: config.commands.maxOutputBytes,
        signal
      }
    });

    console.log("");
    console.log(renderRepairReportForConsole(result, input.verificationKind));

    const lastCommit = [...result.attempts].reverse().find((a) => a.commitSha)?.commitSha;
    const totalApplied = result.attempts.reduce((sum, a) => sum + (a.applyResult?.appliedPaths.length ?? 0), 0);
    if (lastCommit) {
      recordSessionRepair(db, session.id, lastCommit, totalApplied);
    }

    const finalErrorExcerpt =
      result.finalVerification.exitCode !== 0 ? extractErrorExcerpt(result.finalVerification) : undefined;
    const savedPath = await saveRepairReport(
      appDataDir,
      buildSavedRepairReport(
        session.id,
        session.repoPath,
        session.worktreePath,
        input.verificationKind,
        model,
        result,
        finalErrorExcerpt
      )
    );
    console.log(`\nRepair report saved to: ${savedPath}`);

    await appendAuditEntry(appDataDir, {
      type: "command-execution",
      timestamp: new Date().toISOString(),
      repoPath: session.repoPath,
      command: `fireback repair (session ${session.id}, ${input.verificationKind})`,
      exitCode: result.resolved ? 0 : 1,
      timedOut: false,
      truncated: false,
      durationMs: result.attempts.reduce(
        (sum, a) => sum + (a.followUpVerification?.durationMs ?? 0) + a.triggeringVerification.durationMs,
        0
      )
    });

    for (const attempt of result.attempts) {
      if (!attempt.proposal) continue;
      await appendAuditEntry(appDataDir, {
        type: "model-interaction",
        timestamp: new Date().toISOString(),
        repoPath: session.worktreePath,
        request: `repair attempt ${attempt.attempt} for session ${session.id}`,
        model,
        contextFiles: [],
        responseChars: JSON.stringify(attempt.proposal).length,
        durationMs: 0
      });
    }
  } finally {
    db.close();
  }
}
