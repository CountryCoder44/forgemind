import { createHash } from "node:crypto";
import {
  listFileRows,
  listSymbolsForFile,
  markFileEmbedded,
  replaceEmbeddingsForFile,
  upsertProject,
  type FirebackDatabase
} from "../database/index.js";
import { indexRepository } from "../indexer/index-repository.js";
import { readRepositoryFile } from "../repository/read-file.js";
import type { RepositoryHandle } from "../repository/types.js";
import type { EmbeddingProvider } from "../types.js";
import { computeChunks } from "./chunking.js";

export interface EmbedRepositoryOptions {
  embeddingModel: string;
  /** Re-embed every file, ignoring the embedded-content-hash fast path. */
  force?: boolean;
}

export interface EmbedSummary {
  filesConsidered: number;
  filesEmbedded: number;
  filesSkippedUnchanged: number;
  chunksEmbedded: number;
  durationMs: number;
}

export async function embedRepository(
  db: FirebackDatabase,
  handle: RepositoryHandle,
  embeddingProvider: EmbeddingProvider,
  options: EmbedRepositoryOptions
): Promise<EmbedSummary> {
  const startedAt = Date.now();

  // Ensures files/symbols reflect the repository's current on-disk state before we chunk anything.
  await indexRepository(db, handle, { force: options.force });
  const project = upsertProject(db, handle.rootPath);
  const fileRows = listFileRows(db, project.id);

  let filesEmbedded = 0;
  let filesSkippedUnchanged = 0;
  let chunksEmbedded = 0;

  for (const fileRow of fileRows) {
    if (!options.force && fileRow.embeddedContentHash === fileRow.contentHash) {
      filesSkippedUnchanged += 1;
      continue;
    }

    let content: string;
    try {
      content = (await readRepositoryFile(handle, fileRow.relativePath)).content;
    } catch {
      continue; // became unreadable between index and embed; a later index run will reconcile it
    }

    const symbols = listSymbolsForFile(db, fileRow.id);
    const chunks = computeChunks(content, symbols);

    if (chunks.length > 0) {
      const vectors = await embeddingProvider.embed(
        options.embeddingModel,
        chunks.map((chunk) => chunk.text)
      );
      replaceEmbeddingsForFile(
        db,
        fileRow.id,
        chunks.map((chunk, i) => ({
          chunkStartLine: chunk.startLine,
          chunkEndLine: chunk.endLine,
          chunkKind: chunk.kind,
          chunkLabel: chunk.label,
          contentHash: createHash("sha256").update(chunk.text).digest("hex"),
          model: options.embeddingModel,
          vector: vectors[i] ?? []
        }))
      );
      chunksEmbedded += chunks.length;
    } else {
      replaceEmbeddingsForFile(db, fileRow.id, []);
    }

    markFileEmbedded(db, fileRow.id, fileRow.contentHash);
    filesEmbedded += 1;
  }

  return {
    filesConsidered: fileRows.length,
    filesEmbedded,
    filesSkippedUnchanged,
    chunksEmbedded,
    durationMs: Date.now() - startedAt
  };
}
