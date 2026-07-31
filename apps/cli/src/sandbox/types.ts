export interface CommandResult {
  /** Human-readable command line, e.g. "npm run lint" - for display/audit, not re-executable. */
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  truncatedStdout: boolean;
  truncatedStderr: boolean;
}

export interface RunCommandOptions {
  timeoutMs?: number;
  maxOutputBytes?: number;
  signal?: AbortSignal;
}
