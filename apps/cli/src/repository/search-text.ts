import { promises as fs } from "node:fs";
import path from "node:path";
import { looksBinary } from "./binary.js";
import { toRelativePosix } from "./paths.js";
import type { RepositoryHandle, SearchMatch, SearchResult } from "./types.js";

const DEFAULT_MAX_RESULTS = 200;
const DEFAULT_MAX_FILES_SCANNED = 5000;
const MAX_SEARCHABLE_FILE_BYTES = 2_000_000;

export async function searchText(
  handle: RepositoryHandle,
  query: string,
  options: { maxResults?: number; maxFilesScanned?: number } = {}
): Promise<SearchResult> {
  if (query.trim().length === 0) {
    return { matches: [], truncated: false, filesScanned: 0 };
  }
  const maxResults = options.maxResults ?? DEFAULT_MAX_RESULTS;
  const maxFilesScanned = options.maxFilesScanned ?? DEFAULT_MAX_FILES_SCANNED;
  const needle = query.toLowerCase();

  const matches: SearchMatch[] = [];
  let filesScanned = 0;
  let truncated = false;

  async function walk(dirAbsolutePath: string): Promise<void> {
    if (truncated) return;
    const dirents = await fs.readdir(dirAbsolutePath, { withFileTypes: true });
    for (const dirent of dirents) {
      if (truncated) return;
      if (dirent.isSymbolicLink()) continue;

      const entryAbsolutePath = path.join(dirAbsolutePath, dirent.name);
      const entryRelativePath = toRelativePosix(handle.rootPath, entryAbsolutePath);
      if (handle.ignoreMatcher.ignores(entryRelativePath, dirent.isDirectory())) continue;

      if (dirent.isDirectory()) {
        await walk(entryAbsolutePath);
        continue;
      }
      if (!dirent.isFile()) continue;

      if (filesScanned >= maxFilesScanned) {
        truncated = true;
        return;
      }
      filesScanned += 1;

      const stat = await fs.stat(entryAbsolutePath).catch(() => undefined);
      if (!stat || stat.size > MAX_SEARCHABLE_FILE_BYTES) continue;

      const buffer = await fs.readFile(entryAbsolutePath).catch(() => undefined);
      if (!buffer || looksBinary(buffer)) continue;

      const lines = buffer.toString("utf8").split("\n");
      for (let i = 0; i < lines.length; i += 1) {
        const lineText = lines[i] ?? "";
        if (lineText.toLowerCase().includes(needle)) {
          matches.push({ relativePath: entryRelativePath, lineNumber: i + 1, lineText });
          if (matches.length >= maxResults) {
            truncated = true;
            return;
          }
        }
      }
    }
  }

  await walk(handle.rootPath);
  return { matches, truncated, filesScanned };
}
