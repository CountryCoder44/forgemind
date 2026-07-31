import { promises as fs } from "node:fs";
import path from "node:path";
import { PathTraversalError, SymlinkEscapeError } from "./errors.js";

/** Resolves `relativePath` against `rootPath` and rejects any path that escapes the root lexically. */
export function resolveWithinRoot(rootPath: string, relativePath: string): string {
  const resolved = path.resolve(rootPath, relativePath || ".");
  const rel = path.relative(rootPath, resolved);
  if (rel !== "" && (rel.startsWith("..") || path.isAbsolute(rel))) {
    throw new PathTraversalError(relativePath);
  }
  return resolved;
}

/**
 * Follows every symlink in `resolvedPath` and rejects if the real path escapes `realRootPath`.
 * Propagates the underlying fs error (e.g. ENOENT) if the path doesn't exist.
 */
export async function assertRealpathWithinRoot(
  realRootPath: string,
  resolvedPath: string,
  requestedPath: string
): Promise<string> {
  const real = await fs.realpath(resolvedPath);
  const rel = path.relative(realRootPath, real);
  if (rel !== "" && (rel.startsWith("..") || path.isAbsolute(rel))) {
    throw new SymlinkEscapeError(requestedPath);
  }
  return real;
}

/** Converts an absolute path under root into a posix-separated, root-relative path for ignore matching/display. */
export function toRelativePosix(rootPath: string, absolutePath: string): string {
  const rel = path.relative(rootPath, absolutePath);
  return rel.split(path.sep).join("/");
}
