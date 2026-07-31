import { promises as fs } from "node:fs";
import { looksBinary } from "./binary.js";
import { BinaryFileError, FileTooLargeError, IgnoredFileError, NotAFileError } from "./errors.js";
import { assertRealpathWithinRoot, resolveWithinRoot, toRelativePosix } from "./paths.js";
import type { FileContent, RepositoryHandle } from "./types.js";

const MAX_READ_BYTES = 1_000_000;

export async function readRepositoryFile(
  handle: RepositoryHandle,
  relativePath: string,
  options: { maxBytes?: number } = {}
): Promise<FileContent> {
  const maxBytes = options.maxBytes ?? MAX_READ_BYTES;
  const resolved = resolveWithinRoot(handle.rootPath, relativePath);
  await assertRealpathWithinRoot(handle.realRootPath, resolved, relativePath);

  const normalizedRelative = toRelativePosix(handle.rootPath, resolved);
  if (handle.ignoreMatcher.ignores(normalizedRelative)) {
    throw new IgnoredFileError(relativePath);
  }

  const stat = await fs.stat(resolved);
  if (!stat.isFile()) {
    throw new NotAFileError(relativePath);
  }
  if (stat.size > maxBytes) {
    throw new FileTooLargeError(relativePath, stat.size, maxBytes);
  }

  const buffer = await fs.readFile(resolved);
  if (looksBinary(buffer)) {
    throw new BinaryFileError(relativePath);
  }

  const content = buffer.toString("utf8");
  return {
    relativePath: normalizedRelative,
    content,
    sizeBytes: stat.size,
    lineCount: content.length === 0 ? 0 : content.split("\n").length
  };
}
