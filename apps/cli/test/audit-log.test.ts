import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendAuditEntry,
  clearAuditLog,
  readAuditEntries,
  type CommandExecutionAuditEntry,
  type ModelInteractionAuditEntry
} from "../src/audit-log.js";

function makeModelEntry(overrides: Partial<ModelInteractionAuditEntry> = {}): ModelInteractionAuditEntry {
  return {
    type: "model-interaction",
    timestamp: new Date().toISOString(),
    repoPath: "C:\\Projects\\ChromiTap",
    request: "Where is auth handled?",
    model: "qwen2.5-coder",
    contextFiles: [],
    responseChars: 100,
    durationMs: 500,
    ...overrides
  };
}

function makeCommandEntry(overrides: Partial<CommandExecutionAuditEntry> = {}): CommandExecutionAuditEntry {
  return {
    type: "command-execution",
    timestamp: new Date().toISOString(),
    repoPath: "C:\\Projects\\ChromiTap",
    command: "npm run lint",
    exitCode: 0,
    timedOut: false,
    truncated: false,
    durationMs: 500,
    ...overrides
  };
}

describe("audit log", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-audit-test-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("returns an empty list when no entries have been recorded", async () => {
    expect(await readAuditEntries(tmpDir)).toEqual([]);
  });

  it("appends model-interaction entries and reads them back in order", async () => {
    await appendAuditEntry(tmpDir, makeModelEntry({ request: "first" }));
    await appendAuditEntry(tmpDir, makeModelEntry({ request: "second" }));

    const entries = await readAuditEntries(tmpDir);
    expect(entries.map((e) => (e.type === "model-interaction" ? e.request : undefined))).toEqual(["first", "second"]);
  });

  it("appends and round-trips command-execution entries", async () => {
    await appendAuditEntry(tmpDir, makeCommandEntry({ command: "npm run typecheck", exitCode: 1 }));

    const [entry] = await readAuditEntries(tmpDir);
    expect(entry?.type).toBe("command-execution");
    expect(entry).toMatchObject({ command: "npm run typecheck", exitCode: 1 });
  });

  it("mixes both entry types in the same log, in append order", async () => {
    await appendAuditEntry(tmpDir, makeModelEntry({ request: "a question" }));
    await appendAuditEntry(tmpDir, makeCommandEntry({ command: "git status" }));

    const entries = await readAuditEntries(tmpDir);
    expect(entries.map((e) => e.type)).toEqual(["model-interaction", "command-execution"]);
  });

  it("respects the limit by returning only the most recent entries", async () => {
    await appendAuditEntry(tmpDir, makeModelEntry({ request: "first" }));
    await appendAuditEntry(tmpDir, makeModelEntry({ request: "second" }));
    await appendAuditEntry(tmpDir, makeModelEntry({ request: "third" }));

    const entries = await readAuditEntries(tmpDir, 2);
    expect(entries.map((e) => (e.type === "model-interaction" ? e.request : undefined))).toEqual(["second", "third"]);
  });

  it("clears the log file", async () => {
    await appendAuditEntry(tmpDir, makeModelEntry());
    await clearAuditLog(tmpDir);
    expect(await readAuditEntries(tmpDir)).toEqual([]);
  });
});
