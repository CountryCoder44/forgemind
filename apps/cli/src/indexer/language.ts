export type Language = "typescript" | "tsx" | "javascript" | "other";

const EXTENSION_TO_LANGUAGE: Record<string, Language> = {
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "tsx",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript"
};

/** Extension-based language detection. Anything not recognized is "other" (still indexed, no symbols extracted). */
export function detectLanguage(relativePath: string): Language {
  const lastDot = relativePath.lastIndexOf(".");
  if (lastDot === -1) return "other";
  const extension = relativePath.slice(lastDot).toLowerCase();
  return EXTENSION_TO_LANGUAGE[extension] ?? "other";
}

/** Languages with a Tree-sitter symbol/import extractor available. */
export function isParseableLanguage(language: Language): language is "typescript" | "tsx" | "javascript" {
  return language === "typescript" || language === "tsx" || language === "javascript";
}
