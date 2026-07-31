import { resolveCurrentRepository } from "../current-repository.js";
import { listDirectory } from "../repository/list-directory.js";

export async function runLsCommand(repoOverride: string | undefined, subPath: string): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const entries = await listDirectory(handle, subPath);
  if (entries.length === 0) {
    console.log("(empty)");
    return;
  }
  for (const entry of entries) {
    const suffix = entry.type === "directory" ? "/" : entry.type === "symlink" ? "@" : "";
    const size = entry.sizeBytes !== undefined ? ` (${entry.sizeBytes} bytes)` : "";
    console.log(`${entry.name}${suffix}${size}`);
  }
}
