export interface RepositoryHandle {
  /** Absolute, resolved (but not symlink-followed) path the user asked to open. */
  rootPath: string;
  /** Absolute, symlink-resolved path, used to detect symlink escapes. */
  realRootPath: string;
  ignoreMatcher: IgnoreMatcher;
}

export interface IgnoreMatcher {
  /**
   * True if the given root-relative path (posix-separated) should be excluded.
   * Directory-only ignore patterns (e.g. "build/") only match when `isDirectory` is true.
   */
  ignores(relativePath: string, isDirectory?: boolean): boolean;
}

export type EntryType = "file" | "directory" | "symlink";

export interface DirectoryEntry {
  name: string;
  relativePath: string;
  type: EntryType;
  sizeBytes?: number;
}

export interface FileContent {
  relativePath: string;
  content: string;
  sizeBytes: number;
  lineCount: number;
}

export interface SearchMatch {
  relativePath: string;
  lineNumber: number;
  lineText: string;
}

export interface SearchResult {
  matches: SearchMatch[];
  truncated: boolean;
  filesScanned: number;
}

export interface RepositoryMapEntry {
  relativePath: string;
  type: "file" | "directory";
}

export interface RepositoryMap {
  entries: RepositoryMapEntry[];
  truncated: boolean;
}
