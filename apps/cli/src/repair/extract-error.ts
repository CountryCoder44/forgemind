import type { CommandResult } from "../sandbox/types.js";

const DEFAULT_MAX_CHARS = 4000;

/**
 * Extracts "the smallest useful error output" from a failing command: a short header (command,
 * exit code, whether it timed out) plus the *tail* of stderr+stdout, capped to `maxChars`. The
 * tail, not the head, because virtually every CLI tool (tsc, eslint, vitest, a plain script)
 * prints its final error summary at the end, with verbose progress/setup output before it.
 */
export function extractErrorExcerpt(result: CommandResult, maxChars = DEFAULT_MAX_CHARS): string {
  const header = [
    `Command: ${result.command}`,
    `Exit code: ${result.exitCode ?? "null"}`,
    result.timedOut ? `Timed out after ${result.durationMs}ms and was killed.` : ""
  ]
    .filter((line) => line.length > 0)
    .join("\n");

  const combined = [result.stderr.trim(), result.stdout.trim()].filter((s) => s.length > 0).join("\n\n");
  const budget = Math.max(200, maxChars - header.length - 10);
  const body =
    combined.length > budget
      ? `...(truncated, showing the end of the output)...\n${combined.slice(combined.length - budget)}`
      : combined;

  return `${header}\n\n${body}`.trim();
}
