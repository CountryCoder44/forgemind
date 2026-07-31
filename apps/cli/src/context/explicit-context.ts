import { createHash } from "node:crypto";
import type { ContextItem } from "./select-context.js";

/** A caller-pinpointed snippet, e.g. an editor selection, bypassing hybrid retrieval. */
export interface ExplicitContextInput {
  path: string;
  startLine: number;
  endLine: number;
  content: string;
}

export function explicitContextToItem(snippet: ExplicitContextInput, reason: string): ContextItem {
  return {
    path: snippet.path,
    startLine: snippet.startLine,
    endLine: snippet.endLine,
    reason,
    contentHash: createHash("sha256").update(snippet.content).digest("hex").slice(0, 12),
    content: snippet.content
  };
}
