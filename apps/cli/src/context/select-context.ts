import { createHash } from "node:crypto";
import type { FirebackDatabase } from "../database/index.js";
import { readRepositoryFile } from "../repository/read-file.js";
import { getRepositoryMap } from "../repository/repository-map.js";
import { searchText } from "../repository/search-text.js";
import type { RepositoryHandle } from "../repository/types.js";
import { reciprocalRankFusion, semanticSearch, type SemanticCandidate } from "../retrieval/hybrid-search.js";
import type { EmbeddingProvider } from "../types.js";

export interface ContextItem {
  path: string;
  startLine: number;
  endLine: number;
  reason: string;
  contentHash: string;
  content: string;
}

/** When provided, selectContext additionally ranks by embedding similarity and fuses it with keyword ranking. */
export interface SemanticSearchOptions {
  db: FirebackDatabase;
  projectId: number;
  embeddingProvider: EmbeddingProvider;
  embeddingModel: string;
}

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being", "do", "does", "did", "how", "what",
  "where", "when", "why", "which", "who", "whom", "this", "that", "these", "those", "of", "in", "on", "at",
  "to", "for", "and", "or", "but", "with", "from", "it", "its", "as", "by", "about", "into", "if", "then",
  "so", "i", "you", "we", "they", "he", "she"
]);

const MAX_FILES_CONSIDERED = 400;
const MAX_CONTEXT_FILES = 8;
const EXCERPT_LINE_CONTEXT = 5;
const WHOLE_FILE_CHAR_LIMIT = 4000;
const DEFAULT_BUDGET_CHARS = 12_000;
const SEMANTIC_TOP_N = 20;

interface ScoredFile {
  relativePath: string;
  score: number;
  matchedLines: Set<number>;
  filenameKeywords: Set<string>;
  contentKeywordCounts: Map<string, number>;
}

function extractKeywords(question: string): string[] {
  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9_]+/i)
    .filter((token) => token.length >= 3);
  const meaningful = tokens.filter((token) => !STOPWORDS.has(token));
  const chosen = meaningful.length > 0 ? meaningful : tokens;
  return Array.from(new Set(chosen));
}

function getOrCreateScore(scores: Map<string, ScoredFile>, relativePath: string): ScoredFile {
  let scored = scores.get(relativePath);
  if (!scored) {
    scored = {
      relativePath,
      score: 0,
      matchedLines: new Set(),
      filenameKeywords: new Set(),
      contentKeywordCounts: new Map()
    };
    scores.set(relativePath, scored);
  }
  return scored;
}

async function computeKeywordScores(
  handle: RepositoryHandle,
  keywords: string[]
): Promise<Map<string, ScoredFile>> {
  const scores = new Map<string, ScoredFile>();
  if (keywords.length === 0) return scores;

  const map = await getRepositoryMap(handle, { maxEntries: MAX_FILES_CONSIDERED });
  for (const entry of map.entries) {
    if (entry.type !== "file") continue;
    const lowerPath = entry.relativePath.toLowerCase();
    for (const keyword of keywords) {
      if (lowerPath.includes(keyword)) {
        const scored = getOrCreateScore(scores, entry.relativePath);
        scored.score += 5;
        scored.filenameKeywords.add(keyword);
      }
    }
  }

  for (const keyword of keywords) {
    const result = await searchText(handle, keyword, { maxResults: 100 });
    for (const match of result.matches) {
      const scored = getOrCreateScore(scores, match.relativePath);
      scored.score += 1;
      scored.matchedLines.add(match.lineNumber);
      scored.contentKeywordCounts.set(keyword, (scored.contentKeywordCounts.get(keyword) ?? 0) + 1);
    }
  }

  return scores;
}

function buildReason(scored: ScoredFile | undefined, semantic: SemanticCandidate | undefined): string {
  const parts: string[] = [];
  if (scored) {
    if (scored.filenameKeywords.size > 0) {
      const keywords = Array.from(scored.filenameKeywords).map((k) => `"${k}"`).join(", ");
      parts.push(`filename matches ${keywords}`);
    }
    if (scored.contentKeywordCounts.size > 0) {
      const keywords = Array.from(scored.contentKeywordCounts.entries())
        .map(([keyword, count]) => `"${keyword}" (${count}x)`)
        .join(", ");
      parts.push(`content matches ${keywords}`);
    }
  }
  if (semantic) {
    const of = semantic.label ? ` (${semantic.label})` : "";
    parts.push(`semantically similar${of}, similarity ${semantic.similarity.toFixed(2)}`);
  }
  return parts.join("; ");
}

function buildKeywordExcerpt(
  content: string,
  matchedLines: Set<number>,
  budgetChars: number
): { text: string; startLine: number; endLine: number } | undefined {
  if (content.length === 0 || budgetChars <= 0) return undefined;

  if (content.length <= WHOLE_FILE_CHAR_LIMIT && content.length <= budgetChars) {
    return { text: content, startLine: 1, endLine: content.split("\n").length };
  }

  const lines = content.split("\n");
  if (matchedLines.size === 0) {
    const text = content.slice(0, budgetChars);
    return { text, startLine: 1, endLine: text.split("\n").length };
  }

  const sortedLines = Array.from(matchedLines).sort((a, b) => a - b);
  const firstMatch = sortedLines[0] ?? 1;
  const lastMatch = sortedLines[sortedLines.length - 1] ?? firstMatch;
  const startLine = Math.max(1, firstMatch - EXCERPT_LINE_CONTEXT);
  const endLine = Math.min(lines.length, lastMatch + EXCERPT_LINE_CONTEXT);

  const text = lines.slice(startLine - 1, endLine).join("\n").slice(0, budgetChars);
  return { text, startLine, endLine: startLine + text.split("\n").length - 1 };
}

function buildSemanticExcerpt(
  content: string,
  semantic: SemanticCandidate,
  budgetChars: number
): { text: string; startLine: number; endLine: number } | undefined {
  if (content.length === 0 || budgetChars <= 0) return undefined;
  const lines = content.split("\n");
  const text = lines.slice(semantic.startLine - 1, semantic.endLine).join("\n").slice(0, budgetChars);
  if (text.length === 0) return undefined;
  return { text, startLine: semantic.startLine, endLine: semantic.startLine + text.split("\n").length - 1 };
}

/**
 * Hybrid context selection: keyword (filename + literal content matches) and, when `semantic` is
 * provided, embedding-similarity ranking are computed independently at file granularity and fused
 * with Reciprocal Rank Fusion. Falls back to pure keyword behavior if `semantic` is omitted, or if
 * the semantic search itself fails (e.g. embedding model unreachable) - never a hard failure.
 */
export async function selectContext(
  handle: RepositoryHandle,
  question: string,
  options: { budgetChars?: number; maxFiles?: number; semantic?: SemanticSearchOptions } = {}
): Promise<ContextItem[]> {
  const budgetChars = options.budgetChars ?? DEFAULT_BUDGET_CHARS;
  const maxFiles = options.maxFiles ?? MAX_CONTEXT_FILES;
  const keywords = extractKeywords(question);

  const keywordScores = await computeKeywordScores(handle, keywords);
  const keywordRankedPaths = Array.from(keywordScores.values())
    .sort((a, b) => b.score - a.score)
    .map((s) => s.relativePath);

  let semanticCandidates: SemanticCandidate[] = [];
  if (options.semantic) {
    try {
      semanticCandidates = await semanticSearch(
        options.semantic.db,
        options.semantic.projectId,
        options.semantic.embeddingProvider,
        options.semantic.embeddingModel,
        question,
        { topN: SEMANTIC_TOP_N }
      );
    } catch (err) {
      console.warn(`Semantic search unavailable, falling back to keyword search: ${(err as Error).message}`);
    }
  }
  const semanticByPath = new Map(semanticCandidates.map((c) => [c.relativePath, c]));
  const semanticRankedPaths = semanticCandidates.map((c) => c.relativePath);

  if (keywordRankedPaths.length === 0 && semanticRankedPaths.length === 0) return [];

  const fusedScores = reciprocalRankFusion([keywordRankedPaths, semanticRankedPaths]);
  const fusedOrder = Array.from(fusedScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([relativePath]) => relativePath);

  const items: ContextItem[] = [];
  let remainingBudget = budgetChars;

  for (const relativePath of fusedOrder) {
    if (remainingBudget <= 0 || items.length >= maxFiles) break;

    let file;
    try {
      file = await readRepositoryFile(handle, relativePath);
    } catch {
      continue; // ignored/binary/too-large files are silently skipped as context candidates
    }

    const scored = keywordScores.get(relativePath);
    const semantic = semanticByPath.get(relativePath);

    const excerpt = semantic
      ? buildSemanticExcerpt(file.content, semantic, remainingBudget)
      : buildKeywordExcerpt(file.content, scored?.matchedLines ?? new Set(), remainingBudget);
    if (!excerpt) continue;

    items.push({
      path: relativePath,
      startLine: excerpt.startLine,
      endLine: excerpt.endLine,
      reason: buildReason(scored, semantic),
      contentHash: createHash("sha256").update(excerpt.text).digest("hex").slice(0, 12),
      content: excerpt.text
    });
    remainingBudget -= excerpt.text.length;
  }

  return items;
}
