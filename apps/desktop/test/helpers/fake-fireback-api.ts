import { vi } from "vitest";
import type {
  ApplySummary,
  AskStreamEvent,
  AuditEntrySummary,
  MemoryImportPreview,
  MemoryProposalSummary,
  MemorySummary,
  ModelInfo,
  PatchProposalSummary,
  PlanSummary,
  RecentRepo,
  RepoSummary,
  VerificationOutcome
} from "../../src/shared/ipc-types";

/**
 * Deterministic stand-in for the real preload-exposed window.fireback API, the same DI pattern
 * used throughout the project (e.g. createFakeChatProvider) so components are tested without a
 * real Electron IPC bridge.
 */
export function installFakeFirebackApi(overrides: Partial<Window["fireback"]> = {}): Window["fireback"] {
  const listeners = new Set<(requestId: string, event: AskStreamEvent) => void>();

  const api: Window["fireback"] = {
    openRepository: vi.fn(async (rootPath: string): Promise<RepoSummary> => ({
      rootPath,
      fileCount: 1,
      directoryCount: 0,
      truncated: false,
      permissionMode: "explain-only"
    })),
    pickAndOpenRepository: vi.fn(async (): Promise<RepoSummary | null> => null),
    getCurrentRepository: vi.fn(async (): Promise<RepoSummary | null> => null),
    listRecentRepositories: vi.fn(async (): Promise<RecentRepo[]> => []),
    ask: vi.fn(async () => undefined),
    onAskEvent: vi.fn((callback: (requestId: string, event: AskStreamEvent) => void) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    }),
    generatePlan: vi.fn(
      async (): Promise<PlanSummary> => ({
        contextItems: [],
        model: "test-model",
        summary: "",
        assumptions: [],
        relevantFiles: [],
        steps: [],
        risks: [],
        requiresApproval: false,
        savedPath: ""
      })
    ),
    proposePatch: vi.fn(
      async (): Promise<PatchProposalSummary> => ({
        contextItems: [],
        repoPath: "",
        model: "test-model",
        summary: "",
        patches: []
      })
    ),
    applyPatches: vi.fn(
      async (): Promise<ApplySummary> => ({
        sessionId: 1,
        worktreePath: "",
        branchName: "",
        appliedPaths: [],
        skippedPaths: [],
        discardedEmpty: false
      })
    ),
    setDefaultModel: vi.fn(
      async (rootPath: string, model: string | null): Promise<RepoSummary> => ({
        rootPath,
        fileCount: 1,
        directoryCount: 0,
        truncated: false,
        permissionMode: "explain-only",
        defaultModel: model ?? undefined
      })
    ),
    setPermissionMode: vi.fn(
      async (rootPath: string, mode: RepoSummary["permissionMode"]): Promise<RepoSummary> => ({
        rootPath,
        fileCount: 1,
        directoryCount: 0,
        truncated: false,
        permissionMode: mode
      })
    ),
    listInstalledModels: vi.fn(async (): Promise<ModelInfo[]> => []),
    runVerification: vi.fn(async (): Promise<VerificationOutcome> => ({ ranAt: false, reason: "not configured" })),
    listMemories: vi.fn(async (): Promise<MemorySummary[]> => []),
    addMemory: vi.fn(
      async (_rootPath: string, draft: { category: MemorySummary["category"]; text: string }): Promise<MemorySummary> => ({
        id: 1,
        category: draft.category,
        text: draft.text,
        source: "user",
        relatedFiles: [],
        active: true,
        createdAt: "",
        updatedAt: ""
      })
    ),
    suggestMemory: vi.fn(
      async (): Promise<MemoryProposalSummary> => ({
        category: "user-preferences",
        text: "",
        relatedFiles: []
      })
    ),
    saveSuggestedMemory: vi.fn(
      async (_rootPath: string, draft: { category: MemorySummary["category"]; text: string }): Promise<MemorySummary> => ({
        id: 1,
        category: draft.category,
        text: draft.text,
        source: "assistant",
        relatedFiles: [],
        active: true,
        createdAt: "",
        updatedAt: ""
      })
    ),
    editMemory: vi.fn(
      async (id: number): Promise<MemorySummary> => ({
        id,
        category: "user-preferences",
        text: "",
        source: "user",
        relatedFiles: [],
        active: true,
        createdAt: "",
        updatedAt: ""
      })
    ),
    setMemoryActive: vi.fn(
      async (id: number, active: boolean): Promise<MemorySummary> => ({
        id,
        category: "user-preferences",
        text: "",
        source: "user",
        relatedFiles: [],
        active,
        createdAt: "",
        updatedAt: ""
      })
    ),
    deleteMemory: vi.fn(async () => undefined),
    exportMemories: vi.fn(async (): Promise<{ path: string; count: number } | null> => null),
    previewMemoryImport: vi.fn(async (): Promise<MemoryImportPreview | null> => null),
    confirmMemoryImport: vi.fn(async (): Promise<number> => 0),
    listAuditEntries: vi.fn(async (): Promise<AuditEntrySummary[]> => []),
    clearAudit: vi.fn(async () => undefined),
    ...overrides
  };

  (window as unknown as { fireback: Window["fireback"] }).fireback = api;

  return api;
}

export function emitAskEvent(api: Window["fireback"], requestId: string, event: AskStreamEvent): void {
  const onAskEvent = api.onAskEvent as unknown as { mock: { calls: [(requestId: string, event: AskStreamEvent) => void][] } };
  for (const [callback] of onAskEvent.mock.calls) {
    callback(requestId, event);
  }
}
