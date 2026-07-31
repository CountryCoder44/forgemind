import { getAppDataDir } from "../app-data.js";
import { resolveCurrentRepository } from "../current-repository.js";
import { getProjectByRootPath, listOpenApplySessions, openDatabase } from "../database/index.js";

export async function runSessionsCommand(repoOverride: string | undefined): Promise<void> {
  const handle = await resolveCurrentRepository(repoOverride);
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const project = getProjectByRootPath(db, handle.rootPath);
    if (!project) {
      console.log("No apply sessions for this repository yet.");
      return;
    }

    const sessions = listOpenApplySessions(db, project.id);
    if (sessions.length === 0) {
      console.log("No open apply sessions for this repository.");
      return;
    }

    for (const session of sessions) {
      console.log(`[${session.id}] branch ${session.branchName} - ${session.filesChanged} file(s) - ${session.createdAt}`);
      console.log(`     ${session.worktreePath}`);
    }
  } finally {
    db.close();
  }
}
