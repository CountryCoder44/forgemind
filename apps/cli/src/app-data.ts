import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Fireback's own operational data (state, audit log) lives outside any opened repository. */
export function getAppDataDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.FIREBACK_APP_DATA_DIR) return env.FIREBACK_APP_DATA_DIR;
  if (env.APPDATA) return path.join(env.APPDATA, "fireback");
  return path.join(os.homedir(), ".fireback");
}

export interface CliState {
  lastOpenedRepoPath?: string;
}

export async function loadState(appDataDir: string): Promise<CliState> {
  try {
    const raw = await fs.readFile(path.join(appDataDir, "state.json"), "utf8");
    const parsed = JSON.parse(raw) as Partial<CliState>;
    return typeof parsed.lastOpenedRepoPath === "string" ? { lastOpenedRepoPath: parsed.lastOpenedRepoPath } : {};
  } catch {
    return {};
  }
}

export async function saveState(appDataDir: string, state: CliState): Promise<void> {
  await fs.mkdir(appDataDir, { recursive: true });
  await fs.writeFile(path.join(appDataDir, "state.json"), JSON.stringify(state, null, 2), "utf8");
}
