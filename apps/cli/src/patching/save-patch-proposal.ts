import { promises as fs } from "node:fs";
import path from "node:path";
import { slugify, timestampForFilename } from "../slug.js";

export interface SavedPatch {
  path: string;
  originalExcerpt: string;
  replacementExcerpt: string;
  explanation: string;
  confidence: string;
  diff: string;
}

export interface SavedPatchProposal {
  task: string;
  repoPath: string;
  model: string;
  generatedAt: string;
  summary: string;
  patches: SavedPatch[];
}

/**
 * Saves only the *approved* patches from a proposal - this file is the artifact a later "apply"
 * command (Milestone 6) will read. Nothing here touches the actual repository.
 */
export async function savePatchProposal(appDataDir: string, record: SavedPatchProposal): Promise<string> {
  const patchesDir = path.join(appDataDir, "patches");
  await fs.mkdir(patchesDir, { recursive: true });
  const fileName = `patch-${timestampForFilename(new Date())}-${slugify(record.task, 40, "patch")}.json`;
  const filePath = path.join(patchesDir, fileName);
  await fs.writeFile(filePath, JSON.stringify(record, null, 2), "utf8");
  return filePath;
}
