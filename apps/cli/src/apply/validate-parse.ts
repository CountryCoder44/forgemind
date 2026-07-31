import { detectLanguage, getLanguageProfile, isParseableLanguage } from "../indexer/index.js";

export interface ParseCheckResult {
  /** False for languages we don't parse at all (unsupported/non-code files) - not itself a warning sign. */
  checked: boolean;
  hasErrors: boolean;
}

/** Best-effort syntax sanity check after applying a patch: parse errors are a strong signal something broke. */
export function checkParses(relativePath: string, content: string): ParseCheckResult {
  const language = detectLanguage(relativePath);
  if (!isParseableLanguage(language)) {
    return { checked: false, hasErrors: false };
  }
  const profile = getLanguageProfile(language);
  const tree = profile.parser.parse(content);
  return { checked: true, hasErrors: tree.rootNode.hasError };
}
