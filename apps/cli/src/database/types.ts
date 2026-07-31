/**
 * Cumulative capability tiers from the spec's Permission System - each mode can do everything the
 * one before it can, plus one more thing. Defaults to the most restrictive, per the spec ("The
 * initial release must default to Explain Only").
 */
export const PERMISSION_MODES = [
  "explain-only",
  "plan-only",
  "suggest-changes",
  "approved-editing",
  "controlled-agent"
] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export interface ProjectRow {
  id: number;
  rootPath: string;
  createdAt: string;
  lastOpenedAt: string;
  defaultModel?: string;
  permissionMode: PermissionMode;
}

export interface FileRow {
  id: number;
  projectId: number;
  relativePath: string;
  language: string;
  contentHash: string;
  sizeBytes: number;
  modifiedAt: number;
  indexedAt: string;
  /** contentHash as of the last successful `fireback embed` run; undefined if never embedded. */
  embeddedContentHash: string | undefined;
}

export interface SymbolRow {
  id: number;
  fileId: number;
  name: string;
  kind: string;
  startLine: number;
  endLine: number;
  signature: string;
  exported: boolean;
}

export interface ImportRow {
  id: number;
  fileId: number;
  specifier: string;
  isRelative: boolean;
  lineNumber: number;
}

export interface EmbeddingRow {
  id: number;
  fileId: number;
  chunkStartLine: number;
  chunkEndLine: number;
  chunkKind: string;
  chunkLabel: string;
  contentHash: string;
  model: string;
  vector: Float32Array;
}

/** An embedding row joined with its file's relative path, for cross-file semantic ranking. */
export interface EmbeddingWithPath extends EmbeddingRow {
  relativePath: string;
}
