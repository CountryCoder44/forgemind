import { resolveCurrentRepository } from "../current-repository.js";
import { readRepositoryFile } from "../repository/read-file.js";

export async function runCatCommand(repoOverride: string | undefined, filePath: string): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const file = await readRepositoryFile(handle, filePath);
  console.log(file.content);
}
