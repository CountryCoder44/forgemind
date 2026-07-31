import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  deleteFileRow,
  getIndexStats,
  listFileRows,
  replaceImportsForFile,
  replaceSymbolsForFile,
  touchFileRow,
  upsertFileRow,
  upsertProject,
  type FirebackDatabase,
  type IndexStats
} from "../database/index.js";
import { BinaryFileError, FileTooLargeError, NotAFileError } from "../repository/errors.js";
import { readRepositoryFile } from "../repository/read-file.js";
import { getRepositoryMap } from "../repository/repository-map.js";
import type { RepositoryHandle } from "../repository/types.js";
import { extractFromSource } from "./extract-symbols.js";
import { detectLanguage, isParseableLanguage } from "./language.js";

export interface IndexRepositoryOptions {
  /** Ignore cached hash/mtime and re-parse every file. */
  force?: boolean;
  maxEntries?: number;
}

export interface IndexSummary {
  filesScanned: number;
  filesIndexed: number;
  filesUnchanged: number;
  filesRemoved: number;
  filesSkippedUnreadable: number;
  symbolsExtracted: number;
  importsExtracted: number;
  parseErrors: number;
  durationMs: number;
  stats: IndexStats;
}

const DEFAULT_MAX_ENTRIES = 50_000;

export async function indexRepository(
  db: FirebackDatabase,
  handle: RepositoryHandle,
  options: IndexRepositoryOptions = {}
): Promise<IndexSummary> {
  const startedAt = Date.now();
  const project = upsertProject(db, handle.rootPath);

  const map = await getRepositoryMap(handle, { maxEntries: options.maxEntries ?? DEFAULT_MAX_ENTRIES });
  const currentRelativePaths = new Set(map.entries.filter((e) => e.type === "file").map((e) => e.relativePath));
  const existingByPath = new Map(listFileRows(db, project.id).map((row) => [row.relativePath, row]));

  let filesIndexed = 0;
  let filesUnchanged = 0;
  let filesSkippedUnreadable = 0;
  let symbolsExtracted = 0;
  let importsExtracted = 0;
  let parseErrors = 0;

  for (const relativePath of currentRelativePaths) {
    const absolutePath = path.join(handle.rootPath, relativePath);
    const stat = await fs.stat(absolutePath).catch(() => undefined);
    if (!stat) continue; // removed between listing and stat-ing; a later run's removal sweep will reconcile it

    const existing = existingByPath.get(relativePath);
    const mtimeMs = stat.mtimeMs;

    if (!options.force && existing && existing.modifiedAt === mtimeMs) {
      filesUnchanged += 1;
      continue;
    }

    const language = detectLanguage(relativePath);

    let content: string;
    try {
      content = (await readRepositoryFile(handle, relativePath)).content;
    } catch (err) {
      if (err instanceof BinaryFileError || err instanceof FileTooLargeError || err instanceof NotAFileError) {
        filesSkippedUnreadable += 1;
        continue;
      }
      throw err;
    }

    const contentHash = createHash("sha256").update(content).digest("hex");

    if (!options.force && existing && existing.contentHash === contentHash) {
      touchFileRow(db, existing.id, mtimeMs);
      filesUnchanged += 1;
      continue;
    }

    const fileRow = upsertFileRow(db, {
      projectId: project.id,
      relativePath,
      language,
      contentHash,
      sizeBytes: stat.size,
      modifiedAt: mtimeMs
    });

    if (isParseableLanguage(language)) {
      try {
        const { symbols, imports } = extractFromSource(language, content);
        replaceSymbolsForFile(db, fileRow.id, symbols);
        replaceImportsForFile(db, fileRow.id, imports);
        symbolsExtracted += symbols.length;
        importsExtracted += imports.length;
      } catch (err) {
        parseErrors += 1;
        replaceSymbolsForFile(db, fileRow.id, []);
        replaceImportsForFile(db, fileRow.id, []);
        console.warn(`Warning: failed to extract symbols from ${relativePath}: ${(err as Error).message}`);
      }
    }

    filesIndexed += 1;
  }

  let filesRemoved = 0;
  for (const relativePath of existingByPath.keys()) {
    if (!currentRelativePaths.has(relativePath)) {
      deleteFileRow(db, project.id, relativePath);
      filesRemoved += 1;
    }
  }

  return {
    filesScanned: currentRelativePaths.size,
    filesIndexed,
    filesUnchanged,
    filesRemoved,
    filesSkippedUnreadable,
    symbolsExtracted,
    importsExtracted,
    parseErrors,
    durationMs: Date.now() - startedAt,
    stats: getIndexStats(db, project.id)
  };
}
