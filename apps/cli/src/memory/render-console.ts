import type { MemoryRow } from "../database/memories.js";

export function renderMemoryListForConsole(memories: MemoryRow[]): string {
  if (memories.length === 0) return "No memory records found.";
  return memories
    .map((memory) => {
      const status = memory.active ? "active" : "inactive";
      const confidence = memory.confidence ? `, confidence: ${memory.confidence}` : "";
      return (
        `[${memory.id}] (${memory.category}, ${status}${confidence}, source: ${memory.source})\n` +
        `    ${memory.text}`
      );
    })
    .join("\n");
}

export function renderMemoryDetailForConsole(memory: MemoryRow): string {
  const lines = [
    `[${memory.id}] ${memory.category} - ${memory.active ? "active" : "inactive"}`,
    memory.text,
    `source: ${memory.source}`,
    `confidence: ${memory.confidence ?? "(none)"}`,
    `related files: ${memory.relatedFiles.length > 0 ? memory.relatedFiles.join(", ") : "(none)"}`,
    `created: ${memory.createdAt}`,
    `updated: ${memory.updatedAt}`
  ];
  return lines.join("\n");
}

export function renderMemoryProposalForConsole(category: string, text: string, relatedFiles: string[], confidence?: string): string {
  const lines = [`Category: ${category}`, `Text: ${text}`];
  if (relatedFiles.length > 0) lines.push(`Related files: ${relatedFiles.join(", ")}`);
  if (confidence) lines.push(`Confidence: ${confidence}`);
  return lines.join("\n");
}
