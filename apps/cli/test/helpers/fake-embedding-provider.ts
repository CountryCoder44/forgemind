import type { EmbeddingProvider } from "../../src/types.js";

/**
 * Deterministic stand-in for a real embedding model: represents each text as a term-frequency
 * vector over a small fixed vocabulary. Texts sharing vocabulary terms get non-zero cosine
 * similarity; texts with no shared terms are orthogonal (similarity 0). This lets tests verify the
 * ranking/fusion algorithm against known similarity relationships without a live model.
 */
export function createFakeEmbeddingProvider(vocabulary: string[]): EmbeddingProvider {
  return {
    async embed(_model: string, inputs: string[]): Promise<number[][]> {
      return inputs.map((input) => {
        const lower = input.toLowerCase();
        return vocabulary.map((term) => {
          const needle = term.toLowerCase();
          let count = 0;
          let index = lower.indexOf(needle);
          while (index !== -1) {
            count += 1;
            index = lower.indexOf(needle, index + needle.length);
          }
          return count;
        });
      });
    }
  };
}
