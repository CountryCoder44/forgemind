import { listEmbeddingsForProject, type FirebackDatabase } from "../database/index.js";
import type { EmbeddingProvider } from "../types.js";
import { cosineSimilarity } from "./vector-math.js";

export interface SemanticCandidate {
  relativePath: string;
  startLine: number;
  endLine: number;
  label: string;
  similarity: number;
}

const DEFAULT_TOP_N = 20;

/**
 * Embeds `question` and ranks every stored chunk (for the given project + embedding model) by
 * cosine similarity, then collapses to the single best-matching chunk per file.
 */
export async function semanticSearch(
  db: FirebackDatabase,
  projectId: number,
  embeddingProvider: EmbeddingProvider,
  embeddingModel: string,
  question: string,
  options: { topN?: number } = {}
): Promise<SemanticCandidate[]> {
  const rows = listEmbeddingsForProject(db, projectId, embeddingModel);
  if (rows.length === 0) return [];

  const [questionVector] = await embeddingProvider.embed(embeddingModel, [question]);
  if (!questionVector) return [];

  const bestByPath = new Map<string, SemanticCandidate>();
  for (const row of rows) {
    const similarity = cosineSimilarity(questionVector, row.vector);
    const existing = bestByPath.get(row.relativePath);
    if (!existing || similarity > existing.similarity) {
      bestByPath.set(row.relativePath, {
        relativePath: row.relativePath,
        startLine: row.chunkStartLine,
        endLine: row.chunkEndLine,
        label: row.chunkLabel,
        similarity
      });
    }
  }

  return Array.from(bestByPath.values())
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, options.topN ?? DEFAULT_TOP_N);
}

/**
 * Reciprocal Rank Fusion: combines multiple ranked lists into one score per item without needing
 * to normalize or weight scores that live on different scales (keyword score vs. cosine similarity).
 */
export function reciprocalRankFusion(rankings: string[][], k = 60): Map<string, number> {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.forEach((key, index) => {
      scores.set(key, (scores.get(key) ?? 0) + 1 / (k + index + 1));
    });
  }
  return scores;
}
