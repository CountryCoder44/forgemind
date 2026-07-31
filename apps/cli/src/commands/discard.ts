import { getAppDataDir } from "../app-data.js";
import { discardApplySession } from "../apply/index.js";
import { openDatabase } from "../database/index.js";

export async function runDiscardCommand(sessionId: number): Promise<void> {
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const session = await discardApplySession(db, sessionId);
    console.log(`Session ${sessionId}: worktree removed, branch "${session.branchName}" deleted.`);
  } finally {
    db.close();
  }
}
