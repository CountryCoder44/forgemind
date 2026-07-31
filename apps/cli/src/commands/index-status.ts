import { getAppDataDir } from "../app-data.js";
import { resolveCurrentRepository } from "../current-repository.js";
import { getIndexStats, getProjectByRootPath, openDatabase } from "../database/index.js";

export async function runIndexStatusCommand(repoOverride: string | undefined): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const db = await openDatabase(getAppDataDir());
  try {
    const project = getProjectByRootPath(db, handle.rootPath);
    if (!project) {
      console.log(`${handle.rootPath} has not been indexed yet. Run "fireback index" first.`);
      return;
    }

    const stats = getIndexStats(db, project.id);
    console.log(`Project: ${handle.rootPath}`);
    console.log(`  Last indexed: ${stats.lastIndexedAt ?? "(never)"}`);
    console.log(`  Files indexed: ${stats.totalFiles}`);
    for (const [language, count] of Object.entries(stats.byLanguage).sort()) {
      console.log(`    ${language}: ${count}`);
    }
    console.log(`  Symbols: ${stats.totalSymbols}`);
    console.log(`  Imports: ${stats.totalImports}`);
  } finally {
    db.close();
  }
}
