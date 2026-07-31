import { describe, expect, it } from "vitest";
import { extractErrorExcerpt } from "../../src/repair/extract-error.js";
import type { CommandResult } from "../../src/sandbox/types.js";

function makeResult(overrides: Partial<CommandResult> = {}): CommandResult {
  return {
    command: "npm run test",
    exitCode: 1,
    stdout: "",
    stderr: "",
    durationMs: 100,
    timedOut: false,
    truncatedStdout: false,
    truncatedStderr: false,
    ...overrides
  };
}

describe("extractErrorExcerpt", () => {
  it("includes the command and exit code in a header", () => {
    const excerpt = extractErrorExcerpt(makeResult({ stderr: "boom" }));
    expect(excerpt).toContain("Command: npm run test");
    expect(excerpt).toContain("Exit code: 1");
    expect(excerpt).toContain("boom");
  });

  it("notes when the command timed out", () => {
    const excerpt = extractErrorExcerpt(makeResult({ timedOut: true, durationMs: 5000, exitCode: null }));
    expect(excerpt).toMatch(/timed out after 5000ms/i);
  });

  it("falls back to stdout when stderr is empty", () => {
    const excerpt = extractErrorExcerpt(makeResult({ stdout: "error TS2345: nope" }));
    expect(excerpt).toContain("error TS2345: nope");
  });

  it("keeps the tail (not the head) when output exceeds the character budget", () => {
    const longOutput = Array.from({ length: 500 }, (_, i) => `line ${i}`).join("\n");
    const excerpt = extractErrorExcerpt(makeResult({ stdout: longOutput }), 200);
    expect(excerpt).toContain("line 499");
    expect(excerpt).not.toContain("line 0\n");
    expect(excerpt).toContain("truncated");
  });

  it("returns the full output unmodified when it fits within the budget", () => {
    const excerpt = extractErrorExcerpt(makeResult({ stderr: "short error" }), 4000);
    expect(excerpt).not.toContain("truncated");
    expect(excerpt).toContain("short error");
  });
});
