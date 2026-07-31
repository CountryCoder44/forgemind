import { promises as fs } from "node:fs";
import path from "node:path";
import ignorePackage from "ignore";
import type { IgnoreMatcher } from "./types.js";

// The `ignore` package's CJS/ESM type interop under NodeNext resolves the default export
// as an uncallable namespace type, so its shape is asserted manually here.
interface IgnoreInstance {
  add(patterns: string | string[]): IgnoreInstance;
  ignores(pathname: string): boolean;
}
const createIgnoreMatcher = ignorePackage as unknown as () => IgnoreInstance;

export const DEFAULT_IGNORE_PATTERNS = [
  ".git",
  ".fireback",
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".turbo",
  ".cache",
  "*.min.js",
  "*.map",
  "*.lock",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  ".env",
  ".env.*",
  "*.pem",
  "*.key",
  "*.crt",
  "*.p12",
  "*.pfx",
  "id_rsa",
  "id_rsa.*",
  "id_ed25519",
  "id_ed25519.*",
  "*.sqlite",
  "*.sqlite3",
  "*.db",
  ".DS_Store",
  "Thumbs.db"
];

async function readIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
}

/** Builds an ignore matcher from built-in defaults + the repo's own .gitignore + an optional .firebackignore. */
export async function loadIgnoreMatcher(rootPath: string): Promise<IgnoreMatcher> {
  const matcher = createIgnoreMatcher();
  matcher.add(DEFAULT_IGNORE_PATTERNS);

  const gitignore = await readIfExists(path.join(rootPath, ".gitignore"));
  if (gitignore) matcher.add(gitignore);

  const firebackIgnore = await readIfExists(path.join(rootPath, ".firebackignore"));
  if (firebackIgnore) matcher.add(firebackIgnore);

  return {
    ignores(relativePath: string, isDirectory = false): boolean {
      if (!relativePath || relativePath === ".") return false;
      // The `ignore` package has no filesystem awareness: a directory-only pattern like
      // "build/" only matches when the tested path itself carries a trailing slash.
      return matcher.ignores(isDirectory ? `${relativePath}/` : relativePath);
    }
  };
}
