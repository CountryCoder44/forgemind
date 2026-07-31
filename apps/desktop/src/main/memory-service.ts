import { readFile, writeFile } from "node:fs/promises";
import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { MemoryRow } from "@fireback/cli/dist/database/memories.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import type {
  MemoryCategory,
  MemoryConfidence,
  MemoryDraft,
  MemoryExportFormat,
  MemoryImportRecord,
  MemoryProposalSummary,
  MemorySummary
} from "../shared/ipc-types.js";
import { getCurrentDefaultModel } from "./repository-service.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const appDataModule = import("@fireback/cli/dist/app-data.js");
const auditLogModule = import("@fireback/cli/dist/audit-log.js");
const connectionModule = import("@fireback/cli/dist/database/connection.js");
const projectsModule = import("@fireback/cli/dist/database/projects.js");
const memoriesModule = import("@fireback/cli/dist/database/memories.js");
const memoryModule = import("@fireback/cli/dist/memory/index.js");
const resolveModelModule = import("@fireback/cli/dist/resolve-model.js");

function toSummary(row: MemoryRow): MemorySummary {
  return {
    id: row.id,
    category: row.category,
    text: row.text,
    source: row.source,
    relatedFiles: row.relatedFiles,
    confidence: row.confidence,
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export async function listMemories(
  rootPath: string,
  options: { category?: MemoryCategory; includeInactive?: boolean } = {}
): Promise<MemorySummary[]> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { getProjectByRootPath } = await projectsModule;
  const { listMemoriesForProject } = await memoriesModule;

  const db = await openDatabase(getAppDataDir());
  try {
    const project = getProjectByRootPath(db, rootPath);
    if (!project) return [];
    return listMemoriesForProject(db, project.id, options).map(toSummary);
  } finally {
    db.close();
  }
}

/** Directly saves a user- or assistant-authored draft. `source` distinguishes which, matching the CLI's convention. */
export async function addMemory(rootPath: string, draft: MemoryDraft, source: string): Promise<MemorySummary> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { upsertProject } = await projectsModule;
  const { insertMemory, getMemory } = await memoriesModule;

  const db = await openDatabase(getAppDataDir());
  try {
    const project = upsertProject(db, rootPath);
    const id = insertMemory(db, {
      projectId: project.id,
      category: draft.category,
      text: draft.text,
      source,
      relatedFiles: draft.relatedFiles,
      confidence: draft.confidence
    });
    return toSummary(getMemory(db, id) as MemoryRow);
  } finally {
    db.close();
  }
}

/** Asks the model to classify a freeform note - returns a proposal only, saves nothing. */
export async function suggestMemory(
  client: OllamaClient,
  config: FirebackConfig,
  rootPath: string,
  note: string
): Promise<MemoryProposalSummary> {
  const { generateMemoryProposal, MEMORY_SUGGEST_SYSTEM_PROMPT } = await memoryModule;
  const { resolveModel } = await resolveModelModule;
  const { getAppDataDir } = await appDataModule;
  const { appendAuditEntry } = await auditLogModule;

  const modelOverride = await getCurrentDefaultModel();
  const model = await resolveModel(client, config, modelOverride);

  const startedAt = Date.now();
  const proposal = await generateMemoryProposal(client, model, MEMORY_SUGGEST_SYSTEM_PROMPT, `NOTE: ${note}`);

  await appendAuditEntry(getAppDataDir(), {
    type: "model-interaction",
    timestamp: new Date().toISOString(),
    repoPath: rootPath,
    request: note,
    model,
    contextFiles: [],
    responseChars: JSON.stringify(proposal).length,
    durationMs: Date.now() - startedAt
  });

  return {
    category: proposal.category,
    text: proposal.text,
    relatedFiles: proposal.relatedFiles,
    confidence: proposal.confidence
  };
}

export async function editMemory(
  id: number,
  updates: { category?: MemoryCategory; text?: string; relatedFiles?: string[]; confidence?: MemoryConfidence }
): Promise<MemorySummary> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { updateMemory, getMemory } = await memoriesModule;
  const { MemoryNotFoundError } = await memoryModule;

  const db = await openDatabase(getAppDataDir());
  try {
    if (!getMemory(db, id)) throw new MemoryNotFoundError(id);
    updateMemory(db, id, updates);
    return toSummary(getMemory(db, id) as MemoryRow);
  } finally {
    db.close();
  }
}

export async function setMemoryActiveState(id: number, active: boolean): Promise<MemorySummary> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { setMemoryActive, getMemory } = await memoriesModule;
  const { MemoryNotFoundError } = await memoryModule;

  const db = await openDatabase(getAppDataDir());
  try {
    if (!getMemory(db, id)) throw new MemoryNotFoundError(id);
    setMemoryActive(db, id, active);
    return toSummary(getMemory(db, id) as MemoryRow);
  } finally {
    db.close();
  }
}

export async function removeMemory(id: number): Promise<void> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { deleteMemory, getMemory } = await memoriesModule;
  const { MemoryNotFoundError } = await memoryModule;

  const db = await openDatabase(getAppDataDir());
  try {
    if (!getMemory(db, id)) throw new MemoryNotFoundError(id);
    deleteMemory(db, id);
  } finally {
    db.close();
  }
}

/** Writes every (including inactive) memory record for the project to filePath. Returns how many. */
export async function exportMemoriesToPath(rootPath: string, filePath: string, format: MemoryExportFormat): Promise<number> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { getProjectByRootPath } = await projectsModule;
  const { listMemoriesForProject } = await memoriesModule;
  const { serializeMemoriesAsJson, serializeMemoriesAsMarkdown } = await memoryModule;

  const db = await openDatabase(getAppDataDir());
  let rows: MemoryRow[];
  try {
    const project = getProjectByRootPath(db, rootPath);
    rows = project ? listMemoriesForProject(db, project.id, { includeInactive: true }) : [];
  } finally {
    db.close();
  }

  const serialized = format === "json" ? serializeMemoriesAsJson(rows) : serializeMemoriesAsMarkdown(rows);
  await writeFile(filePath, serialized, "utf8");
  return rows.length;
}

/** Reads and parses an import file without saving anything - the renderer reviews these before confirmImport. */
export async function previewMemoryImport(filePath: string, format: MemoryExportFormat): Promise<MemoryImportRecord[]> {
  const { parseMemoriesFromJson, parseMemoriesFromMarkdown } = await memoryModule;
  const raw = await readFile(filePath, "utf8");
  return format === "json" ? parseMemoriesFromJson(raw) : parseMemoriesFromMarkdown(raw);
}

export async function confirmMemoryImport(rootPath: string, records: MemoryImportRecord[]): Promise<number> {
  const { getAppDataDir } = await appDataModule;
  const { openDatabase } = await connectionModule;
  const { upsertProject } = await projectsModule;
  const { insertMemory } = await memoriesModule;

  const db = await openDatabase(getAppDataDir());
  try {
    const project = upsertProject(db, rootPath);
    for (const record of records) {
      insertMemory(db, {
        projectId: project.id,
        category: record.category,
        text: record.text,
        source: record.source,
        relatedFiles: record.relatedFiles,
        confidence: record.confidence
      });
    }
    return records.length;
  } finally {
    db.close();
  }
}
