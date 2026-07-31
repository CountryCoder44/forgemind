export interface SymbolLike {
  name: string;
  kind: string;
  startLine: number;
  endLine: number;
}

export interface Chunk {
  startLine: number;
  endLine: number;
  kind: "symbol" | "whole_file" | "window";
  /** Human-readable label for context explanations, e.g. "function login". Empty for whole_file/window chunks. */
  label: string;
  text: string;
}

const WHOLE_FILE_CHAR_LIMIT = 4000;
const WINDOW_LINES = 60;
const WINDOW_OVERLAP = 10;

/**
 * Chunks a file for embedding: one chunk per top-level symbol (methods are excluded - they're
 * already covered by their class's chunk), plus a whole-file chunk when the file is small enough
 * that it adds real value. Files with no top-level symbols (unsupported language, or genuinely
 * symbol-less) fall back to fixed-size overlapping line windows so they're still searchable.
 */
export function computeChunks(content: string, symbols: SymbolLike[]): Chunk[] {
  if (content.trim().length === 0) return [];

  const lines = content.split("\n");
  const chunks: Chunk[] = [];
  const topLevelSymbols = symbols.filter((s) => s.kind !== "method");

  for (const symbol of topLevelSymbols) {
    const text = lines.slice(symbol.startLine - 1, symbol.endLine).join("\n");
    if (text.trim().length === 0) continue;
    chunks.push({
      startLine: symbol.startLine,
      endLine: symbol.endLine,
      kind: "symbol",
      label: `${symbol.kind} ${symbol.name}`,
      text
    });
  }

  if (content.length <= WHOLE_FILE_CHAR_LIMIT) {
    chunks.push({ startLine: 1, endLine: lines.length, kind: "whole_file", label: "", text: content });
  } else if (topLevelSymbols.length === 0) {
    const step = WINDOW_LINES - WINDOW_OVERLAP;
    for (let start = 0; start < lines.length; start += step) {
      const end = Math.min(lines.length, start + WINDOW_LINES);
      const text = lines.slice(start, end).join("\n");
      if (text.trim().length > 0) {
        chunks.push({ startLine: start + 1, endLine: end, kind: "window", label: "", text });
      }
      if (end === lines.length) break;
    }
  }

  return chunks;
}
