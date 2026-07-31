import { promises as fs } from "node:fs";
import path from "node:path";
import { assertRealpathWithinRoot, resolveWithinRoot, toRelativePosix } from "./paths.js";
import type { DirectoryEntry, RepositoryHandle } from "./types.js";

export async function listDirectory(handle: RepositoryHandle, relativeDir = ""): Promise<DirectoryEntry[]> {
  const resolved = resolveWithinRoot(handle.rootPath, relativeDir);
  await assertRealpathWithinRoot(handle.realRootPath, resolved, relativeDir || ".");

  const dirents = await fs.readdir(resolved, { withFileTypes: true });

  const entries: DirectoryEntry[] = [];
  for (const dirent of dirents) {
    const entryAbsolutePath = path.join(resolved, dirent.name);
    const entryRelativePath = toRelativePosix(handle.rootPath, entryAbsolutePath);
    if (handle.ignoreMatcher.ignores(entryRelativePath, dirent.isDirectory())) continue;

    const type = dirent.isSymbolicLink() ? "symlink" : dirent.isDirectory() ? "directory" : "file";
    let sizeBytes: number | undefined;
    if (type === "file") {
      const stat = await fs.stat(entryAbsolutePath).catch(() => undefined);
      sizeBytes = stat?.size;
    }
    entries.push({ name: dirent.name, relativePath: entryRelativePath, type, sizeBytes });
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));
  return entries;
}
