// See main/index.ts for why "electron" must be imported via default-import + destructure.
import electron, { type IpcRendererEvent } from "electron";
import type {
  ApplySummary,
  ApprovedPatch,
  AskStreamEvent,
  AuditEntrySummary,
  MemoryCategory,
  MemoryConfidence,
  MemoryDraft,
  MemoryExportFormat,
  MemoryImportPreview,
  MemoryImportRecord,
  MemoryProposalSummary,
  MemorySummary,
  ModelInfo,
  PatchProposalSummary,
  PermissionMode,
  PlanSummary,
  RecentRepo,
  RepoSummary,
  VerificationKind,
  VerificationOutcome
} from "../shared/ipc-types.js";

const { contextBridge, ipcRenderer } = electron;

const api = {
  openRepository: (path: string): Promise<RepoSummary> => ipcRenderer.invoke("repository:open", path),
  pickAndOpenRepository: (): Promise<RepoSummary | null> => ipcRenderer.invoke("repository:pick-and-open"),
  getCurrentRepository: (): Promise<RepoSummary | null> => ipcRenderer.invoke("repository:get-current"),
  listRecentRepositories: (): Promise<RecentRepo[]> => ipcRenderer.invoke("repository:list-recent"),
  ask: (requestId: string, prompt: string): Promise<void> => ipcRenderer.invoke("ask:start", requestId, prompt),
  onAskEvent: (callback: (requestId: string, event: AskStreamEvent) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, requestId: string, askEvent: AskStreamEvent) =>
      callback(requestId, askEvent);
    ipcRenderer.on("ask:event", listener);
    return () => ipcRenderer.removeListener("ask:event", listener);
  },
  generatePlan: (task: string): Promise<PlanSummary> => ipcRenderer.invoke("plan:generate", task),
  proposePatch: (task: string): Promise<PatchProposalSummary> => ipcRenderer.invoke("patch:propose", task),
  applyPatches: (
    repoPath: string,
    task: string,
    model: string,
    summary: string,
    patches: ApprovedPatch[]
  ): Promise<ApplySummary> => ipcRenderer.invoke("patch:apply", { repoPath, task, model, summary, patches }),
  setDefaultModel: (rootPath: string, model: string | null): Promise<RepoSummary> =>
    ipcRenderer.invoke("project:set-default-model", rootPath, model),
  setPermissionMode: (rootPath: string, mode: PermissionMode): Promise<RepoSummary> =>
    ipcRenderer.invoke("project:set-permission-mode", rootPath, mode),
  listInstalledModels: (): Promise<ModelInfo[]> => ipcRenderer.invoke("models:list"),
  runVerification: (kind: VerificationKind): Promise<VerificationOutcome> => ipcRenderer.invoke("verify:run", kind),
  listMemories: (rootPath: string, category?: MemoryCategory, includeInactive?: boolean): Promise<MemorySummary[]> =>
    ipcRenderer.invoke("memory:list", rootPath, category, includeInactive),
  addMemory: (rootPath: string, draft: MemoryDraft): Promise<MemorySummary> =>
    ipcRenderer.invoke("memory:add", rootPath, draft),
  suggestMemory: (rootPath: string, note: string): Promise<MemoryProposalSummary> =>
    ipcRenderer.invoke("memory:suggest", rootPath, note),
  saveSuggestedMemory: (rootPath: string, draft: MemoryDraft): Promise<MemorySummary> =>
    ipcRenderer.invoke("memory:save-suggested", rootPath, draft),
  editMemory: (
    id: number,
    updates: { category?: MemoryCategory; text?: string; relatedFiles?: string[]; confidence?: MemoryConfidence }
  ): Promise<MemorySummary> => ipcRenderer.invoke("memory:edit", id, updates),
  setMemoryActive: (id: number, active: boolean): Promise<MemorySummary> =>
    ipcRenderer.invoke("memory:set-active", id, active),
  deleteMemory: (id: number): Promise<void> => ipcRenderer.invoke("memory:delete", id),
  exportMemories: (rootPath: string, format: MemoryExportFormat): Promise<{ path: string; count: number } | null> =>
    ipcRenderer.invoke("memory:export", rootPath, format),
  previewMemoryImport: (): Promise<MemoryImportPreview | null> => ipcRenderer.invoke("memory:import-preview"),
  confirmMemoryImport: (rootPath: string, records: MemoryImportRecord[]): Promise<number> =>
    ipcRenderer.invoke("memory:import-confirm", rootPath, records),
  listAuditEntries: (limit?: number): Promise<AuditEntrySummary[]> => ipcRenderer.invoke("audit:list", limit),
  clearAudit: (): Promise<void> => ipcRenderer.invoke("audit:clear")
};

export type FirebackApi = typeof api;

contextBridge.exposeInMainWorld("fireback", api);
