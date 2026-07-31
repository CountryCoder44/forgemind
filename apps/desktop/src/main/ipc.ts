import path from "node:path";
// See main/index.ts for why "electron" must be imported via default-import + destructure.
import electron, { type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import type {
  ApprovedPatch,
  MemoryCategory,
  MemoryConfidence,
  MemoryDraft,
  MemoryExportFormat,
  MemoryImportRecord,
  PermissionMode,
  VerificationKind
} from "../shared/ipc-types.js";
import { applyApprovedPatches } from "./apply-service.js";
import { streamAsk } from "./ask-service.js";
import { clearAudit, listAuditEntries } from "./audit-service.js";
import {
  addMemory,
  confirmMemoryImport,
  editMemory,
  exportMemoriesToPath,
  listMemories,
  previewMemoryImport,
  removeMemory,
  setMemoryActiveState,
  suggestMemory
} from "./memory-service.js";
import { generatePlan } from "./plan-service.js";
import { proposePatch } from "./patch-service.js";
import { requirePermission } from "./permission.js";
import {
  getCurrentPermissionMode,
  getCurrentRepository,
  getPermissionModeForRepo,
  listRecentRepositories,
  openRepositoryAndRemember,
  setDefaultModel,
  setPermissionMode
} from "./repository-service.js";
import { runVerification } from "./verify-service.js";

const { dialog, ipcMain } = electron;

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const configModule = import("@fireback/cli/dist/config.js");
const ollamaClientModule = import("@fireback/cli/dist/ollama-client.js");

async function buildClient() {
  const { loadConfig } = await configModule;
  const { OllamaClient } = await ollamaClientModule;
  const config = await loadConfig();
  const client = new OllamaClient({ baseUrl: config.ollama.baseUrl, requestTimeoutMs: config.ollama.requestTimeoutMs });
  return { client, config };
}

export interface PatchApplyRequest {
  repoPath: string;
  task: string;
  model: string;
  summary: string;
  patches: ApprovedPatch[];
}

export function registerIpcHandlers(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle("repository:open", (_event: IpcMainInvokeEvent, inputPath: string) =>
    openRepositoryAndRemember(inputPath)
  );

  ipcMain.handle("repository:pick-and-open", async () => {
    const window = getWindow();
    const result = window
      ? await dialog.showOpenDialog(window, { properties: ["openDirectory"] })
      : await dialog.showOpenDialog({ properties: ["openDirectory"] });
    if (result.canceled || result.filePaths.length === 0) return null;
    return openRepositoryAndRemember(result.filePaths[0] as string);
  });

  ipcMain.handle("repository:get-current", () => getCurrentRepository());

  ipcMain.handle("repository:list-recent", (_event: IpcMainInvokeEvent, limit?: number) =>
    listRecentRepositories(limit)
  );

  ipcMain.handle("project:set-default-model", (_event: IpcMainInvokeEvent, rootPath: string, model: string | null) =>
    setDefaultModel(rootPath, model)
  );

  ipcMain.handle("project:set-permission-mode", (_event: IpcMainInvokeEvent, rootPath: string, mode: PermissionMode) =>
    setPermissionMode(rootPath, mode)
  );

  ipcMain.handle("models:list", async () => {
    const { client } = await buildClient();
    return client.listModels();
  });

  ipcMain.handle("ask:start", async (event: IpcMainInvokeEvent, requestId: string, prompt: string) => {
    const { client, config } = await buildClient();
    try {
      for await (const askEvent of streamAsk(client, config, prompt)) {
        event.sender.send("ask:event", requestId, askEvent);
      }
    } catch (err) {
      event.sender.send("ask:event", requestId, {
        type: "error",
        message: err instanceof Error ? err.message : String(err)
      });
    }
  });

  ipcMain.handle("plan:generate", async (_event: IpcMainInvokeEvent, task: string) => {
    requirePermission(await getCurrentPermissionMode(), "plan-only", "Generate a plan");
    const { client, config } = await buildClient();
    return generatePlan(client, config, task);
  });

  ipcMain.handle("patch:propose", async (_event: IpcMainInvokeEvent, task: string) => {
    requirePermission(await getCurrentPermissionMode(), "suggest-changes", "Propose patches");
    const { client, config } = await buildClient();
    return proposePatch(client, config, task);
  });

  ipcMain.handle("patch:apply", async (_event: IpcMainInvokeEvent, request: PatchApplyRequest) => {
    requirePermission(await getPermissionModeForRepo(request.repoPath), "approved-editing", "Apply patches");
    return applyApprovedPatches(request.repoPath, request.task, request.model, request.summary, request.patches);
  });

  ipcMain.handle("verify:run", async (_event: IpcMainInvokeEvent, kind: VerificationKind) => {
    requirePermission(await getCurrentPermissionMode(), "suggest-changes", `Run ${kind}`);
    return runVerification(kind);
  });

  ipcMain.handle(
    "memory:list",
    (_event: IpcMainInvokeEvent, rootPath: string, category?: MemoryCategory, includeInactive?: boolean) =>
      listMemories(rootPath, { category, includeInactive })
  );

  ipcMain.handle("memory:add", (_event: IpcMainInvokeEvent, rootPath: string, draft: MemoryDraft) =>
    addMemory(rootPath, draft, "user")
  );

  ipcMain.handle("memory:suggest", async (_event: IpcMainInvokeEvent, rootPath: string, note: string) => {
    const { client, config } = await buildClient();
    return suggestMemory(client, config, rootPath, note);
  });

  ipcMain.handle("memory:save-suggested", (_event: IpcMainInvokeEvent, rootPath: string, draft: MemoryDraft) =>
    addMemory(rootPath, draft, "assistant")
  );

  ipcMain.handle(
    "memory:edit",
    (
      _event: IpcMainInvokeEvent,
      id: number,
      updates: { category?: MemoryCategory; text?: string; relatedFiles?: string[]; confidence?: MemoryConfidence }
    ) => editMemory(id, updates)
  );

  ipcMain.handle("memory:set-active", (_event: IpcMainInvokeEvent, id: number, active: boolean) =>
    setMemoryActiveState(id, active)
  );

  ipcMain.handle("memory:delete", (_event: IpcMainInvokeEvent, id: number) => removeMemory(id));

  ipcMain.handle("memory:export", async (_event: IpcMainInvokeEvent, rootPath: string, format: MemoryExportFormat) => {
    const window = getWindow();
    const extension = format === "json" ? "json" : "md";
    const defaultPath = `fireback-memory.${extension}`;
    const options = {
      defaultPath,
      filters: [{ name: format === "json" ? "JSON" : "Markdown", extensions: [extension] }]
    };
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;

    const count = await exportMemoriesToPath(rootPath, result.filePath, format);
    return { path: result.filePath, count };
  });

  ipcMain.handle("memory:import-preview", async () => {
    const window = getWindow();
    const options = { properties: ["openFile" as const], filters: [{ name: "Memory files", extensions: ["json", "md"] }] };
    const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return null;

    const filePath = result.filePaths[0] as string;
    const format: MemoryExportFormat = path.extname(filePath).toLowerCase() === ".json" ? "json" : "markdown";
    const records = await previewMemoryImport(filePath, format);
    return { path: filePath, format, records };
  });

  ipcMain.handle("memory:import-confirm", (_event: IpcMainInvokeEvent, rootPath: string, records: MemoryImportRecord[]) =>
    confirmMemoryImport(rootPath, records)
  );

  ipcMain.handle("audit:list", (_event: IpcMainInvokeEvent, limit?: number) => listAuditEntries(limit));

  ipcMain.handle("audit:clear", () => clearAudit());
}
