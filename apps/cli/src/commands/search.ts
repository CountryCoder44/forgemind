import { resolveCurrentRepository } from "../current-repository.js";
import { searchText } from "../repository/search-text.js";

export async function runSearchCommand(repoOverride: string | undefined, query: string): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const result = await searchText(handle, query);
  if (result.matches.length === 0) {
    console.log("No matches.");
    return;
  }
  for (const match of result.matches) {
    console.log(`${match.relativePath}:${match.lineNumber}: ${match.lineText.trim()}`);
  }
  console.log(
    `\n${result.matches.length} match(es) across ${result.filesScanned} file(s) scanned.${
      result.truncated ? " (truncated)" : ""
    }`
  );
}
