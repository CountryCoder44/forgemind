import { promises as fs } from "node:fs";
import path from "node:path";

export interface AuditContextFile {
  path: string;
  reason: string;
  startLine: number;
  endLine: number;
  contentHash: string;
}

export interface ModelInteractionAuditEntry {
  type: "model-interaction";
  timestamp: string;
  repoPath: string;
  request: string;
  model: string;
  contextFiles: AuditContextFile[];
  responseChars: number;
  durationMs: number;
}

export interface CommandExecutionAuditEntry {
  type: "command-execution";
  timestamp: string;
  repoPath: string;
  command: string;
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
  durationMs: number;
}

export type AuditEntry = ModelInteractionAuditEntry | CommandExecutionAuditEntry;

const AUDIT_LOG_FILENAME = "audit.log.jsonl";

export async function appendAuditEntry(appDataDir: string, entry: AuditEntry): Promise<void> {
  await fs.mkdir(appDataDir, { recursive: true });
  await fs.appendFile(path.join(appDataDir, AUDIT_LOG_FILENAME), `${JSON.stringify(entry)}\n`, "utf8");
}

export async function readAuditEntries(appDataDir: string, limit?: number): Promise<AuditEntry[]> {
  let raw: string;
  try {
    raw = await fs.readFile(path.join(appDataDir, AUDIT_LOG_FILENAME), "utf8");
  } catch {
    return [];
  }
  const entries = raw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as AuditEntry);
  return limit ? entries.slice(-limit) : entries;
}

export async function clearAuditLog(appDataDir: string): Promise<void> {
  await fs.rm(path.join(appDataDir, AUDIT_LOG_FILENAME), { force: true });
}
