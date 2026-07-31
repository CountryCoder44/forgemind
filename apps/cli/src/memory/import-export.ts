import { z } from "zod";
import { MEMORY_CATEGORIES, type MemoryCategory, type MemoryRow } from "../database/memories.js";
import { MemoryImportError } from "./errors.js";

/**
 * Portable shape for a memory record, excluding id/projectId/active/timestamps - those are either
 * not meaningful outside the database they came from (id, projectId) or are re-established fresh
 * on import (active, timestamps).
 */
export interface ExportedMemory {
  category: MemoryCategory;
  text: string;
  source: string;
  relatedFiles: string[];
  confidence?: "high" | "medium" | "low";
}

const ExportedMemorySchema = z.object({
  category: z.enum(MEMORY_CATEGORIES),
  text: z.string().min(1),
  source: z.string().min(1),
  relatedFiles: z.array(z.string()).default([]),
  confidence: z.enum(["high", "medium", "low"]).optional()
});

export function toExportedMemory(row: MemoryRow): ExportedMemory {
  return {
    category: row.category,
    text: row.text,
    source: row.source,
    relatedFiles: row.relatedFiles,
    confidence: row.confidence
  };
}

export function serializeMemoriesAsJson(memories: MemoryRow[]): string {
  return JSON.stringify(memories.map(toExportedMemory), null, 2);
}

export function parseMemoriesFromJson(raw: string): ExportedMemory[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new MemoryImportError(`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  const result = z.array(ExportedMemorySchema).safeParse(parsed);
  if (!result.success) {
    throw new MemoryImportError(`JSON does not match the expected memory export shape: ${result.error.message}`);
  }
  return result.data;
}

/**
 * Markdown export/import intentionally drops source/confidence/relatedFiles metadata and renders
 * a flat "## category" + "- statement" bullet list - matching the plain bullet-list style the
 * project's own spec used for its own memory example, so a human can hand-author or edit one of
 * these directly. Full-fidelity round-tripping (including metadata) is what JSON export is for.
 */
export function serializeMemoriesAsMarkdown(memories: MemoryRow[]): string {
  const byCategory = new Map<MemoryCategory, MemoryRow[]>();
  for (const memory of memories) {
    const bucket = byCategory.get(memory.category) ?? [];
    bucket.push(memory);
    byCategory.set(memory.category, bucket);
  }

  const lines = ["# Fireback Project Memory", ""];
  for (const category of MEMORY_CATEGORIES) {
    const entries = byCategory.get(category);
    if (!entries || entries.length === 0) continue;
    lines.push(`## ${category}`, "");
    for (const entry of entries) {
      lines.push(`- ${entry.text.replace(/\r?\n/g, " ")}`);
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function parseMemoriesFromMarkdown(raw: string): ExportedMemory[] {
  const categorySet = new Set<string>(MEMORY_CATEGORIES);
  const results: ExportedMemory[] = [];
  let currentCategory: MemoryCategory | undefined;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("# ")) continue;

    const headingMatch = /^##\s+(.*)$/.exec(line);
    if (headingMatch?.[1]) {
      const heading = headingMatch[1].trim().toLowerCase();
      if (!categorySet.has(heading)) {
        throw new MemoryImportError(
          `Unknown memory category heading "${headingMatch[1].trim()}". Valid categories: ${MEMORY_CATEGORIES.join(", ")}`
        );
      }
      currentCategory = heading as MemoryCategory;
      continue;
    }

    const bulletMatch = /^[-*]\s+(.*)$/.exec(line);
    if (bulletMatch?.[1]) {
      const text = bulletMatch[1].trim();
      if (text.length === 0) continue;
      if (!currentCategory) {
        throw new MemoryImportError(
          `Found a bullet before any "## <category>" heading: "${text}". Add a heading first - valid categories: ` +
            MEMORY_CATEGORIES.join(", ")
        );
      }
      results.push({ category: currentCategory, text, source: "import", relatedFiles: [] });
      continue;
    }

    throw new MemoryImportError(
      `Unrecognized line in memory Markdown (expected "## category", "- statement", or a blank line): "${line}"`
    );
  }

  return results;
}
