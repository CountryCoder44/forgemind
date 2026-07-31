import { getAppDataDir, saveState } from "../app-data.js";
import { openRepository } from "../repository/open-repository.js";
import { getRepositoryMap } from "../repository/repository-map.js";

export async function runOpenCommand(inputPath: string): Promise<void> {
  const handle = await openRepository(inputPath);
  const map = await getRepositoryMap(handle);
  const fileCount = map.entries.filter((e) => e.type === "file").length;
  const dirCount = map.entries.filter((e) => e.type === "directory").length;

  await saveState(getAppDataDir(), { lastOpenedRepoPath: handle.rootPath });

  console.log(`Opened repository: ${handle.rootPath}`);
  console.log("  Git repository: yes");
  console.log(`  Visible files: ${fileCount}${map.truncated ? " (truncated)" : ""}`);
  console.log(`  Visible directories: ${dirCount}`);
}
