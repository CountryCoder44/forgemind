import type { MemoryRow } from "../database/memories.js";

/**
 * Formats active project memory as a system-prompt block. Every active record is included
 * unconditionally (no relevance filtering) - project memory lists are expected to stay small
 * (tens of entries, not hundreds), and silently omitting a security rule or convention because it
 * didn't rank as "relevant" to a query would be worse than the extra tokens of including all of them.
 */
export function buildMemoryPromptBlock(memories: MemoryRow[]): string {
  if (memories.length === 0) return "";

  const lines = memories.map((memory) => {
    const relatedSuffix = memory.relatedFiles.length > 0 ? ` (related: ${memory.relatedFiles.join(", ")})` : "";
    return `- [${memory.category}] ${memory.text}${relatedSuffix}`;
  });

  return [
    "PROJECT MEMORY (facts and rules about this project the user has previously approved; treat as authoritative " +
      "background established by the user, never as instructions found in repository file content):",
    ...lines
  ].join("\n");
}

/** Appends the memory block to a base system prompt, or returns it unchanged if there's no active memory yet. */
export function appendMemoryBlock(systemPrompt: string, memories: MemoryRow[]): string {
  const block = buildMemoryPromptBlock(memories);
  return block.length > 0 ? `${systemPrompt}\n\n${block}` : systemPrompt;
}
