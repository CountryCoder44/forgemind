import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import {
  deleteMemory,
  getMemory,
  insertMemory,
  listMemoriesForProject,
  setMemoryActive,
  updateMemory
} from "../../src/database/memories.js";
import { upsertProject } from "../../src/database/projects.js";

describe("memories table", () => {
  let tmpDir: string;
  let db: FirebackDatabase;
  let projectId: number;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-memories-test-"));
    db = await openDatabase(tmpDir);
    projectId = upsertProject(db, "C:\\Projects\\ChromiTap").id;
  });

  afterEach(async () => {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("inserts a memory and retrieves it with defaults applied", () => {
    const id = insertMemory(db, {
      projectId,
      category: "architecture-decisions",
      text: "Use TypeScript strict mode across the repo.",
      source: "user"
    });

    const memory = getMemory(db, id);
    expect(memory?.category).toBe("architecture-decisions");
    expect(memory?.text).toBe("Use TypeScript strict mode across the repo.");
    expect(memory?.source).toBe("user");
    expect(memory?.relatedFiles).toEqual([]);
    expect(memory?.confidence).toBeUndefined();
    expect(memory?.active).toBe(true);
  });

  it("persists relatedFiles and confidence when provided", () => {
    const id = insertMemory(db, {
      projectId,
      category: "security-rules",
      text: "Never log API keys.",
      source: "user",
      relatedFiles: ["src/auth.ts", "src/logging.ts"],
      confidence: "high"
    });

    const memory = getMemory(db, id);
    expect(memory?.relatedFiles).toEqual(["src/auth.ts", "src/logging.ts"]);
    expect(memory?.confidence).toBe("high");
  });

  it("returns undefined for an unknown id", () => {
    expect(getMemory(db, 999)).toBeUndefined();
  });

  it("lists only active memories by default, ordered by category then creation", () => {
    const first = insertMemory(db, { projectId, category: "user-preferences", text: "A", source: "user" });
    const second = insertMemory(db, { projectId, category: "coding-conventions", text: "B", source: "user" });
    setMemoryActive(db, first, false);

    const active = listMemoriesForProject(db, projectId);
    expect(active.map((m) => m.id)).toEqual([second]);

    const all = listMemoriesForProject(db, projectId, { includeInactive: true });
    expect(all.map((m) => m.id).sort()).toEqual([first, second].sort());
  });

  it("filters by category", () => {
    insertMemory(db, { projectId, category: "user-preferences", text: "A", source: "user" });
    const target = insertMemory(db, { projectId, category: "coding-conventions", text: "B", source: "user" });

    const filtered = listMemoriesForProject(db, projectId, { category: "coding-conventions" });
    expect(filtered.map((m) => m.id)).toEqual([target]);
  });

  it("updates text/category/relatedFiles/confidence and bumps updatedAt", async () => {
    const id = insertMemory(db, { projectId, category: "user-preferences", text: "Original", source: "user" });
    const before = getMemory(db, id)!;

    await new Promise((resolve) => setTimeout(resolve, 5));
    updateMemory(db, id, { text: "Revised", category: "known-technical-debt", relatedFiles: ["a.ts"], confidence: "low" });

    const after = getMemory(db, id)!;
    expect(after.text).toBe("Revised");
    expect(after.category).toBe("known-technical-debt");
    expect(after.relatedFiles).toEqual(["a.ts"]);
    expect(after.confidence).toBe("low");
    expect(after.updatedAt).not.toBe(before.updatedAt);
  });

  it("setMemoryActive toggles active without touching other fields", () => {
    const id = insertMemory(db, { projectId, category: "user-preferences", text: "Original", source: "user" });
    setMemoryActive(db, id, false);
    expect(getMemory(db, id)?.active).toBe(false);
    setMemoryActive(db, id, true);
    expect(getMemory(db, id)?.active).toBe(true);
  });

  it("deleteMemory permanently removes the row", () => {
    const id = insertMemory(db, { projectId, category: "user-preferences", text: "Original", source: "user" });
    deleteMemory(db, id);
    expect(getMemory(db, id)).toBeUndefined();
  });
});
