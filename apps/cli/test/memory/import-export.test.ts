import { describe, expect, it } from "vitest";
import type { MemoryRow } from "../../src/database/memories.js";
import { MemoryImportError } from "../../src/memory/errors.js";
import {
  parseMemoriesFromJson,
  parseMemoriesFromMarkdown,
  serializeMemoriesAsJson,
  serializeMemoriesAsMarkdown
} from "../../src/memory/import-export.js";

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

describe("JSON export/import", () => {
  it("round-trips category, text, source, relatedFiles, and confidence", () => {
    const memories = [
      makeMemory({ text: "Fact one.", relatedFiles: ["a.ts"], confidence: "high" }),
      makeMemory({ id: 2, category: "security-rules", text: "Fact two.", source: "assistant" })
    ];

    const json = serializeMemoriesAsJson(memories);
    const parsed = parseMemoriesFromJson(json);

    expect(parsed).toEqual([
      { category: "architecture-decisions", text: "Fact one.", source: "user", relatedFiles: ["a.ts"], confidence: "high" },
      { category: "security-rules", text: "Fact two.", source: "assistant", relatedFiles: [] }
    ]);
  });

  it("throws MemoryImportError on invalid JSON", () => {
    expect(() => parseMemoriesFromJson("{not json")).toThrow(MemoryImportError);
  });

  it("throws MemoryImportError when the shape doesn't match (bad category)", () => {
    const bad = JSON.stringify([{ category: "not-a-real-category", text: "x", source: "user", relatedFiles: [] }]);
    expect(() => parseMemoriesFromJson(bad)).toThrow(MemoryImportError);
  });
});

describe("Markdown export/import", () => {
  it("groups memories by category as headings with plain bullets", () => {
    const markdown = serializeMemoriesAsMarkdown([
      makeMemory({ category: "security-rules", text: "Never log API keys." }),
      makeMemory({ category: "architecture-decisions", text: "Use TypeScript strict mode." })
    ]);
    expect(markdown).toContain("## architecture-decisions");
    expect(markdown).toContain("- Use TypeScript strict mode.");
    expect(markdown).toContain("## security-rules");
    expect(markdown).toContain("- Never log API keys.");
  });

  it("round-trips category and text (metadata is intentionally dropped)", () => {
    const memories = [makeMemory({ category: "user-preferences", text: "Product name is ChromiTap." })];
    const markdown = serializeMemoriesAsMarkdown(memories);
    const parsed = parseMemoriesFromMarkdown(markdown);
    expect(parsed).toEqual([{ category: "user-preferences", text: "Product name is ChromiTap.", source: "import", relatedFiles: [] }]);
  });

  it("parses a hand-authored flat bullet list under a single heading", () => {
    const raw = ["## user-preferences", "- Use TypeScript strict mode.", "- Product name is ChromiTap."].join("\n");
    const parsed = parseMemoriesFromMarkdown(raw);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.category).toBe("user-preferences");
  });

  it("throws MemoryImportError for an unknown category heading", () => {
    const raw = "## not-a-real-category\n- Some fact.";
    expect(() => parseMemoriesFromMarkdown(raw)).toThrow(MemoryImportError);
  });

  it("throws MemoryImportError for a bullet before any heading", () => {
    const raw = "- Some fact before a heading.";
    expect(() => parseMemoriesFromMarkdown(raw)).toThrow(MemoryImportError);
  });

  it("throws MemoryImportError for an unrecognized line", () => {
    const raw = "## user-preferences\nJust a stray paragraph, not a bullet.";
    expect(() => parseMemoriesFromMarkdown(raw)).toThrow(MemoryImportError);
  });
});
