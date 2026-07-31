import { resolveCurrentRepository } from "../current-repository.js";
import { getRepositoryMap, renderRepositoryMapAsTree } from "../repository/repository-map.js";

export async function runMapCommand(repoOverride: string | undefined): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const map = await getRepositoryMap(handle);
  console.log(renderRepositoryMapAsTree(map));
  if (map.truncated) {
    console.log("\n(repository map truncated at the configured entry limit)");
  }
}
