import type { PermissionMode, RecentRepo, RepoSummary } from "../shared/ipc-types.js";

/**
 * Plain, Electron-free functions - kept separate from ipc.ts (which wires these to ipcMain/dialog)
 * the same way the CLI keeps command logic separate from its readline/commander wiring, so this is
 * directly unit-testable against a real fixture repo and a real temp app-data directory.
 *
 * @fireback/cli's compiled output is a native ES module, but this Electron main process is
 * CommonJS (see main/index.ts for why - Electron's own ESM support has a loader crash on this
 * version). A CJS module can't synchronously require() an ESM file, only dynamic import() works;
 * each of these is requested once at module load and cached by Node's module registry.
 */
const appDataModule = import("@fireback/cli/dist/app-data.js");
const connectionModule = import("@fireback/cli/dist/database/connection.js");
const projectsModule = import("@fireback/cli/dist/database/projects.js");
const openRepositoryModule = import("@fireback/cli/dist/repository/open-repository.js");
const repositoryMapModule = import("@fireback/cli/dist/repository/repository-map.js");

const DEFAULT_PERMISSION_MODE: PermissionMode = "explain-only";

/** Reads (without creating) the project's stored settings - defaults if it isn't a known project yet. */
async function readProjectSettings(rootPath: string): Promise<{ defaultModel?: string; permissionMode: PermissionMode }> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { getProjectByRootPath } = await projectsModule;

  const db = await openDatabase(getAppDataDir());
  try {
    const project = getProjectByRootPath(db, rootPath);
    return {
      defaultModel: project?.defaultModel,
      permissionMode: project?.permissionMode ?? DEFAULT_PERMISSION_MODE
    };
  } finally {
    db.close();
  }
}

async function summarizeRepository(inputPath: string): Promise<RepoSummary> {
  const { openRepository } = await openRepositoryModule;
  const { getRepositoryMap } = await repositoryMapModule;
  const handle = await openRepository(inputPath);
  const map = await getRepositoryMap(handle);
  const settings = await readProjectSettings(handle.rootPath);

  return {
    rootPath: handle.rootPath,
    fileCount: map.entries.filter((e) => e.type === "file").length,
    directoryCount: map.entries.filter((e) => e.type === "directory").length,
    truncated: map.truncated,
    ...settings
  };
}

/** Opens a repository, remembering it as the current one and registering it as a known project. */
export async function openRepositoryAndRemember(inputPath: string): Promise<RepoSummary> {
  const summary = await summarizeRepository(inputPath);

  const { getAppDataDir, saveState } = await appDataModule;
  const appDataDir = getAppDataDir();
  await saveState(appDataDir, { lastOpenedRepoPath: summary.rootPath });

  const { openDatabase } = await connectionModule;
  const { upsertProject } = await projectsModule;
  const db = await openDatabase(appDataDir);
  try {
    upsertProject(db, summary.rootPath);
  } finally {
    db.close();
  }

  return summary;
}

/** Read-only: the last-opened repository, if any and if it still exists. Doesn't touch stored state. */
export async function getCurrentRepository(): Promise<RepoSummary | null> {
  const { getAppDataDir, loadState } = await appDataModule;
  const state = await loadState(getAppDataDir());
  if (!state.lastOpenedRepoPath) return null;
  try {
    return await summarizeRepository(state.lastOpenedRepoPath);
  } catch {
    return null;
  }
}

/** The last-opened repository's permission mode, or the default if none has ever been opened. */
export async function getCurrentPermissionMode(): Promise<PermissionMode> {
  const { getAppDataDir, loadState } = await appDataModule;
  const state = await loadState(getAppDataDir());
  if (!state.lastOpenedRepoPath) return DEFAULT_PERMISSION_MODE;
  return (await readProjectSettings(state.lastOpenedRepoPath)).permissionMode;
}

/** A specific repository's permission mode, e.g. for checking the repo a patch-apply request names. */
export async function getPermissionModeForRepo(rootPath: string): Promise<PermissionMode> {
  return (await readProjectSettings(rootPath)).permissionMode;
}

/** The last-opened repository's stored model override, if any - without the cost of a full repo-map walk. */
export async function getCurrentDefaultModel(): Promise<string | undefined> {
  const { getAppDataDir, loadState } = await appDataModule;
  const state = await loadState(getAppDataDir());
  if (!state.lastOpenedRepoPath) return undefined;
  return (await readProjectSettings(state.lastOpenedRepoPath)).defaultModel;
}

export async function listRecentRepositories(limit = 10): Promise<RecentRepo[]> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { listRecentProjects } = await projectsModule;

  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    return listRecentProjects(db, limit).map((project) => ({
      rootPath: project.rootPath,
      lastOpenedAt: project.lastOpenedAt
    }));
  } finally {
    db.close();
  }
}

/** Pass null to clear back to auto-resolution (config default / single-installed-model auto-select). */
export async function setDefaultModel(rootPath: string, model: string | null): Promise<RepoSummary> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { upsertProject, setProjectDefaultModel } = await projectsModule;

  const db = await openDatabase(getAppDataDir());
  try {
    const project = upsertProject(db, rootPath);
    setProjectDefaultModel(db, project.id, model);
  } finally {
    db.close();
  }
  return summarizeRepository(rootPath);
}

export async function setPermissionMode(rootPath: string, mode: PermissionMode): Promise<RepoSummary> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { upsertProject, setProjectPermissionMode } = await projectsModule;

  const db = await openDatabase(getAppDataDir());
  try {
    const project = upsertProject(db, rootPath);
    setProjectPermissionMode(db, project.id, mode);
  } finally {
    db.close();
  }
  return summarizeRepository(rootPath);
}
