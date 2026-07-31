/**
 * Cumulative capability tiers from the spec's Permission System (mirrors @fireback/cli's
 * database-owned PermissionMode) - each mode can do everything the one before it can, plus one
 * more thing. Duplicated here (rather than imported from @fireback/cli) since the renderer can't
 * reach into the CLI package at all - this is plain, desktop-owned display/gating data, not logic.
 */
export const PERMISSION_MODES = [
  "explain-only",
  "plan-only",
  "suggest-changes",
  "approved-editing",
  "controlled-agent"
] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export const PERMISSION_TIERS: Record<PermissionMode, number> = {
  "explain-only": 0,
  "plan-only": 1,
  "suggest-changes": 2,
  "approved-editing": 3,
  "controlled-agent": 4
};

export const PERMISSION_MODE_LABELS: Record<PermissionMode, string> = {
  "explain-only": "Explain Only",
  "plan-only": "Plan Only",
  "suggest-changes": "Suggest Changes",
  "approved-editing": "Approved Editing",
  "controlled-agent": "Controlled Agent"
};

export const PERMISSION_MODE_DESCRIPTIONS: Record<PermissionMode, string> = {
  "explain-only": "Read approved repository files and answer questions. Cannot change files or run commands.",
  "plan-only": "Everything Explain Only can do, plus inspect the repository and create implementation plans.",
  "suggest-changes": "Everything Plan Only can do, plus generate patch proposals and run verification checks (test/lint/typecheck/build).",
  "approved-editing": "Everything Suggest Changes can do, plus apply explicitly approved patches into an isolated worktree.",
  "controlled-agent": "Everything Approved Editing can do. (The autonomous repair loop isn't wired into the desktop app yet - use the CLI's `fireback repair` for now.)"
};

export function hasPermission(current: PermissionMode, required: PermissionMode): boolean {
  return PERMISSION_TIERS[current] >= PERMISSION_TIERS[required];
}

export interface RepoSummary {
  rootPath: string;
  fileCount: number;
  directoryCount: number;
  truncated: boolean;
  defaultModel?: string;
  permissionMode: PermissionMode;
}

export interface RecentRepo {
  rootPath: string;
  lastOpenedAt: string;
}

export interface ContextItemSummary {
  path: string;
  startLine: number;
  endLine: number;
  reason: string;
}

export type AskStreamEvent =
  | { type: "context"; items: ContextItemSummary[] }
  | { type: "token"; content: string }
  | { type: "done"; model: string; responseChars: number; durationMs: number }
  | { type: "error"; message: string };

export interface AnnotatedFileRefSummary {
  path: string;
  reason: string;
  exists: boolean;
}

export interface PlanStepSummary {
  id: string;
  description: string;
  files: { path: string; exists: boolean }[];
  verification: string[];
}

export interface PlanSummary {
  contextItems: ContextItemSummary[];
  model: string;
  summary: string;
  assumptions: string[];
  relevantFiles: AnnotatedFileRefSummary[];
  steps: PlanStepSummary[];
  risks: string[];
  requiresApproval: boolean;
  savedPath: string;
}

export type PatchConfidence = "high" | "medium" | "low";
export type PatchStatus = "valid" | "stale" | "ambiguous" | "not-found" | "ignored";

/** Everything needed to display one proposed patch and, if valid, let the user approve/apply it. */
export interface PatchSummary {
  path: string;
  status: PatchStatus;
  reason?: string;
  diff?: string;
  originalExcerpt: string;
  replacementExcerpt: string;
  explanation: string;
  confidence: PatchConfidence;
}

export interface PatchProposalSummary {
  contextItems: ContextItemSummary[];
  repoPath: string;
  model: string;
  summary: string;
  patches: PatchSummary[];
}

/** The subset of a valid PatchSummary the renderer sends back when the user approves it. */
export interface ApprovedPatch {
  path: string;
  originalExcerpt: string;
  replacementExcerpt: string;
  explanation: string;
  confidence: PatchConfidence;
  diff: string;
}

export interface ApplySummary {
  sessionId: number;
  worktreePath: string;
  branchName: string;
  appliedPaths: string[];
  skippedPaths: { path: string; reason?: string }[];
  finalDiff?: string;
  discardedEmpty: boolean;
}

export interface ModelInfo {
  name: string;
  sizeBytes?: number;
  modifiedAt?: string;
}

export type VerificationKind = "test" | "lint" | "typecheck" | "build";

export type VerificationOutcome =
  | {
      ranAt: true;
      command: string;
      exitCode: number | null;
      timedOut: boolean;
      stdout: string;
      stderr: string;
      truncatedStdout: boolean;
      truncatedStderr: boolean;
      durationMs: number;
    }
  | { ranAt: false; reason: string };

/** Mirrors @fireback/cli's database-owned MEMORY_CATEGORIES - see the PermissionMode comment above for why this is duplicated rather than imported. */
export const MEMORY_CATEGORIES = [
  "product-requirements",
  "architecture-decisions",
  "coding-conventions",
  "security-rules",
  "naming-conventions",
  "testing-requirements",
  "important-file-locations",
  "rejected-approaches",
  "user-preferences",
  "known-technical-debt"
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export type MemoryConfidence = "high" | "medium" | "low";

export interface MemorySummary {
  id: number;
  category: MemoryCategory;
  text: string;
  source: string;
  relatedFiles: string[];
  confidence?: MemoryConfidence;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** What the user (or the model, for a suggestion) supplies to create a memory record. */
export interface MemoryDraft {
  category: MemoryCategory;
  text: string;
  relatedFiles?: string[];
  confidence?: MemoryConfidence;
}

/** A model-proposed memory record awaiting approval - not yet saved. */
export type MemoryProposalSummary = MemoryDraft;

export type MemoryExportFormat = "json" | "markdown";

/** One record parsed from an import file, awaiting a confirm step before being saved. */
export interface MemoryImportRecord {
  category: MemoryCategory;
  text: string;
  source: string;
  relatedFiles: string[];
  confidence?: MemoryConfidence;
}

export interface MemoryImportPreview {
  path: string;
  format: MemoryExportFormat;
  records: MemoryImportRecord[];
}

export interface AuditContextFileSummary {
  path: string;
  reason: string;
  startLine: number;
  endLine: number;
  contentHash: string;
}

export type AuditEntrySummary =
  | {
      type: "model-interaction";
      timestamp: string;
      repoPath: string;
      request: string;
      model: string;
      contextFiles: AuditContextFileSummary[];
      responseChars: number;
      durationMs: number;
    }
  | {
      type: "command-execution";
      timestamp: string;
      repoPath: string;
      command: string;
      exitCode: number | null;
      timedOut: boolean;
      truncated: boolean;
      durationMs: number;
    };
