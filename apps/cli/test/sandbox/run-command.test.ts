import os from "node:os";
import { describe, expect, it } from "vitest";
import { CommandCancelledError } from "../../src/sandbox/errors.js";
import { runAllowlistedCommand } from "../../src/sandbox/run-command.js";

describe("runAllowlistedCommand", () => {
  it("captures stdout and a zero exit code on success", async () => {
    const result = await runAllowlistedCommand(
      process.execPath,
      ["-e", "console.log('hello from child')"],
      os.tmpdir(),
      "node -e ..."
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("hello from child");
    expect(result.timedOut).toBe(false);
  });

  it("captures stderr and a non-zero exit code on failure", async () => {
    const result = await runAllowlistedCommand(
      process.execPath,
      ["-e", "console.error('boom'); process.exit(2)"],
      os.tmpdir(),
      "node -e ..."
    );
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain("boom");
  });

  it("runs in the given working directory", async () => {
    const result = await runAllowlistedCommand(
      process.execPath,
      ["-e", "console.log(process.cwd())"],
      os.tmpdir(),
      "node -e ..."
    );
    // Resolve both sides the same way to avoid short-path/case mismatches on Windows.
    expect(result.stdout.trim().toLowerCase()).toBe(os.tmpdir().toLowerCase());
  });

  it("kills the process and reports timedOut once the timeout elapses", async () => {
    const result = await runAllowlistedCommand(
      process.execPath,
      ["-e", "setTimeout(() => {}, 30000)"],
      os.tmpdir(),
      "node -e ...",
      { timeoutMs: 300 }
    );
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).not.toBe(0);
  }, 10_000);

  it("truncates output once it exceeds the configured byte cap", async () => {
    const result = await runAllowlistedCommand(
      process.execPath,
      ["-e", "process.stdout.write('x'.repeat(5000))"],
      os.tmpdir(),
      "node -e ...",
      { maxOutputBytes: 100 }
    );
    expect(result.truncatedStdout).toBe(true);
    expect(result.stdout.length).toBeLessThanOrEqual(100);
  });

  it("rejects with CommandCancelledError when aborted mid-run", async () => {
    const controller = new AbortController();
    const promise = runAllowlistedCommand(
      process.execPath,
      ["-e", "setTimeout(() => {}, 30000)"],
      os.tmpdir(),
      "node -e ...",
      { signal: controller.signal }
    );
    setTimeout(() => controller.abort(), 100);

    await expect(promise).rejects.toThrow(CommandCancelledError);
  }, 10_000);
});
