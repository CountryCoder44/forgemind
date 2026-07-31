import { spawn } from "node:child_process";
import { CommandCancelledError } from "./errors.js";
import type { CommandResult, RunCommandOptions } from "./types.js";

const DEFAULT_TIMEOUT_MS = 5 * 60_000;
const DEFAULT_MAX_OUTPUT_BYTES = 200_000;

function appendCapped(
  current: string,
  chunk: Buffer,
  maxBytes: number
): { text: string; truncated: boolean } {
  if (current.length >= maxBytes) {
    return { text: current, truncated: true };
  }
  const combined = current + chunk.toString("utf8");
  if (combined.length > maxBytes) {
    return { text: combined.slice(0, maxBytes), truncated: true };
  }
  return { text: combined, truncated: false };
}

/**
 * Spawns `executable` with a fixed argv array (never a shell string - no shell chaining, no
 * redirects, no injection surface), in `cwd`, with a hard timeout and per-stream output cap.
 * `displayCommand` is only for showing/logging a human-readable command line.
 */
export async function runAllowlistedCommand(
  executable: string,
  args: string[],
  cwd: string,
  displayCommand: string,
  options: RunCommandOptions = {}
): Promise<CommandResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;

  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    let stdout = "";
    let stderr = "";
    let truncatedStdout = false;
    let truncatedStderr = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(executable, args, {
      cwd,
      shell: false,
      windowsHide: true,
      signal: options.signal
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => {
      const result = appendCapped(stdout, chunk, maxOutputBytes);
      stdout = result.text;
      truncatedStdout = truncatedStdout || result.truncated;
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      const result = appendCapped(stderr, chunk, maxOutputBytes);
      stderr = result.text;
      truncatedStderr = truncatedStderr || result.truncated;
    });

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err.name === "AbortError") {
        reject(new CommandCancelledError(displayCommand));
        return;
      }
      reject(new Error(`Failed to run "${displayCommand}": ${err.message}`));
    });

    child.on("close", (exitCode) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        command: displayCommand,
        exitCode,
        stdout,
        stderr,
        durationMs: Date.now() - startedAt,
        timedOut,
        truncatedStdout,
        truncatedStderr
      });
    });
  });
}
