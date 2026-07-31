import { getAppDataDir } from "../app-data.js";
import { openDatabase } from "../database/index.js";
import { resolveCurrentRepository } from "../current-repository.js";
import { indexRepository, type IndexSummary } from "../indexer/index-repository.js";

function printSummary(summary: IndexSummary): void {
  console.log(`Scanned: ${summary.filesScanned} file(s)`);
  console.log(`  Indexed (new/changed): ${summary.filesIndexed}`);
  console.log(`  Unchanged (skipped): ${summary.filesUnchanged}`);
  console.log(`  Removed: ${summary.filesRemoved}`);
  console.log(`  Skipped (binary/too large): ${summary.filesSkippedUnreadable}`);
  if (summary.parseErrors > 0) {
    console.log(`  Parse errors: ${summary.parseErrors}`);
  }
  console.log(`  Symbols extracted this run: ${summary.symbolsExtracted}`);
  console.log(`  Imports extracted this run: ${summary.importsExtracted}`);
  console.log(`  Duration: ${summary.durationMs}ms`);
  console.log();
  console.log(`Index totals: ${summary.stats.totalFiles} files, ${summary.stats.totalSymbols} symbols, ${summary.stats.totalImports} imports`);
}

export async function runIndexCommand(repoOverride: string | undefined, force: boolean): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const db = await openDatabase(getAppDataDir());
  try {
    console.log(`${force ? "Reindexing" : "Indexing"} ${handle.rootPath} ...`);
    const summary = await indexRepository(db, handle, { force });
    printSummary(summary);
  } finally {
    db.close();
  }
}
