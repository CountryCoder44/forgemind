import { describe, expect, it } from "vitest";
import type { MemoryRow } from "../../src/database/memories.js";
import { appendMemoryBlock, buildMemoryPromptBlock } from "../../src/memory/prompt-block.js";

function makeMemory(overrides: Partial<MemoryRow> = {}): MemoryRow {
  return {
    id: 1,
    projectId: 1,
    category: "architecture-decisions",
    text: "Use TypeScript strict mode.",
    source: "user",
    relatedFiles: [],
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

describe("buildMemoryPromptBlock", () => {
  it("returns an empty string for no memories", () => {
    expect(buildMemoryPromptBlock([])).toBe("");
  });

  it("includes the category tag and text for each memory", () => {
    const block = buildMemoryPromptBlock([makeMemory({ text: "Avoid any." })]);
    expect(block).toContain("[architecture-decisions] Avoid any.");
    expect(block).toContain("PROJECT MEMORY");
  });

  it("appends related files when present", () => {
    const block = buildMemoryPromptBlock([makeMemory({ relatedFiles: ["src/a.ts", "src/b.ts"] })]);
    expect(block).toContain("(related: src/a.ts, src/b.ts)");
  });

  it("includes one line per memory, in the given order", () => {
    const block = buildMemoryPromptBlock([
      makeMemory({ id: 1, text: "First fact." }),
      makeMemory({ id: 2, category: "security-rules", text: "Second fact." })
    ]);
    const firstIndex = block.indexOf("First fact.");
    const secondIndex = block.indexOf("Second fact.");
    expect(firstIndex).toBeGreaterThan(-1);
    expect(secondIndex).toBeGreaterThan(firstIndex);
  });
});

describe("appendMemoryBlock", () => {
  it("returns the base prompt unchanged when there are no memories", () => {
    expect(appendMemoryBlock("BASE PROMPT", [])).toBe("BASE PROMPT");
  });

  it("appends the memory block after the base prompt when memories exist", () => {
    const result = appendMemoryBlock("BASE PROMPT", [makeMemory()]);
    expect(result.startsWith("BASE PROMPT\n\n")).toBe(true);
    expect(result).toContain("[architecture-decisions]");
  });
});
