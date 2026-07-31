import { promises as fs } from "node:fs";
import path from "node:path";
import { toRelativePosix } from "./paths.js";
import type { RepositoryHandle, RepositoryMap, RepositoryMapEntry } from "./types.js";

const DEFAULT_MAX_ENTRIES = 2000;
const DEFAULT_MAX_DEPTH = 12;

export async function getRepositoryMap(
  handle: RepositoryHandle,
  options: { maxEntries?: number; maxDepth?: number } = {}
): Promise<RepositoryMap> {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;

  const entries: RepositoryMapEntry[] = [];
  let truncated = false;

  async function walk(dirAbsolutePath: string, depth: number): Promise<void> {
    if (truncated) return;
    const dirents = await fs.readdir(dirAbsolutePath, { withFileTypes: true });
    const sorted = [...dirents].sort((a, b) => a.name.localeCompare(b.name));
    for (const dirent of sorted) {
      if (truncated) return;
      if (entries.length >= maxEntries) {
        truncated = true;
        return;
      }
      if (dirent.isSymbolicLink()) continue;

      const entryAbsolutePath = path.join(dirAbsolutePath, dirent.name);
      const entryRelativePath = toRelativePosix(handle.rootPath, entryAbsolutePath);
      if (handle.ignoreMatcher.ignores(entryRelativePath, dirent.isDirectory())) continue;

      if (dirent.isDirectory()) {
        entries.push({ relativePath: entryRelativePath, type: "directory" });
        if (depth < maxDepth) {
          await walk(entryAbsolutePath, depth + 1);
        }
        continue;
      }
      if (dirent.isFile()) {
        entries.push({ relativePath: entryRelativePath, type: "file" });
      }
    }
  }

  await walk(handle.rootPath, 0);
  return { entries, truncated };
}

export function renderRepositoryMapAsTree(map: RepositoryMap): string {
  const lines = map.entries.map((entry) => {
    const depth = entry.relativePath.split("/").length - 1;
    const indent = "  ".repeat(depth);
    const name = entry.relativePath.split("/").pop();
    const label = entry.type === "directory" ? `${name}/` : name;
    return `${indent}${label}`;
  });
  if (map.truncated) lines.push("... (truncated)");
  return lines.join("\n");
}
