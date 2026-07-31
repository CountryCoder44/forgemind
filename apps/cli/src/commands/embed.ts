import { getAppDataDir } from "../app-data.js";
import type { FirebackConfig } from "../config.js";
import { resolveCurrentRepository } from "../current-repository.js";
import { countEmbeddingsForProject, getProjectByRootPath, openDatabase } from "../database/index.js";
import type { OllamaClient } from "../ollama-client.js";
import { embedRepository } from "../retrieval/embed-repository.js";

export async function runEmbedCommand(
  client: OllamaClient,
  config: FirebackConfig,
  repoOverride: string | undefined,
  force: boolean
): Promise<void> {
  const embeddingModel = config.ollama.embeddingModel;
  if (!embeddingModel) {
    throw new Error(
      'No embedding model configured. Set "ollama.embeddingModel" in fireback.config.json (e.g. "nomic-embed-text").'
    );
  }

  const handle = await resolveCurrentRepository(repoOverride);
  const db = await openDatabase(getAppDataDir());
  try {
    console.log(`Embedding ${handle.rootPath} with "${embeddingModel}" ...`);
    const summary = await embedRepository(db, handle, client, { embeddingModel, force });

    console.log(`Files considered: ${summary.filesConsidered}`);
    console.log(`  Embedded (new/changed): ${summary.filesEmbedded}`);
    console.log(`  Unchanged (skipped): ${summary.filesSkippedUnchanged}`);
    console.log(`  Chunks embedded this run: ${summary.chunksEmbedded}`);
    console.log(`  Duration: ${summary.durationMs}ms`);

    const project = getProjectByRootPath(db, handle.rootPath);
    if (project) {
      console.log(`  Total chunks stored: ${countEmbeddingsForProject(db, project.id)}`);
    }
  } finally {
    db.close();
  }
}
