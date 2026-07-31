import { promises as fs } from "node:fs";
import { getAppDataDir } from "../app-data.js";
import { appendAuditEntry } from "../audit-log.js";
import type { FirebackConfig } from "../config.js";
import { resolveCurrentRepository } from "../current-repository.js";
import {
  deleteMemory,
  getMemory,
  getProjectByRootPath,
  insertMemory,
  listMemoriesForProject,
  openDatabase,
  setMemoryActive,
  updateMemory,
  upsertProject,
  type MemoryCategory,
  type MemoryConfidence
} from "../database/index.js";
import {
  generateMemoryProposal,
  MEMORY_SUGGEST_SYSTEM_PROMPT,
  MemoryNotFoundError,
  parseMemoriesFromJson,
  parseMemoriesFromMarkdown,
  renderMemoryDetailForConsole,
  renderMemoryListForConsole,
  renderMemoryProposalForConsole,
  serializeMemoriesAsJson,
  serializeMemoriesAsMarkdown
} from "../memory/index.js";
import type { OllamaClient } from "../ollama-client.js";
import type { ApprovalPrompt } from "../patching/approval.js";
import { resolveModel } from "../resolve-model.js";

async function isApproved(prompt: ApprovalPrompt, question: string): Promise<boolean> {
  const answer = (await prompt(question)).trim().toLowerCase();
  return answer === "y" || answer === "yes";
}

export interface MemoryAddInput {
  repoOverride?: string;
  text: string;
  category: MemoryCategory;
  relatedFiles?: string[];
  confidence?: MemoryConfidence;
}

/** Directly saves a user-authored memory record - still confirmed before writing, matching every other write path in the CLI. */
export async function runMemoryAddCommand(input: MemoryAddInput, prompt: ApprovalPrompt): Promise<void> {
  const handle = await resolveCurrentRepository(input.repoOverride);
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    console.log("About to save this memory record:");
    console.log(renderMemoryProposalForConsole(input.category, input.text, input.relatedFiles ?? [], input.confidence));

    if (!(await isApproved(prompt, "Save this memory? [y/n]: "))) {
      console.log("Aborted; nothing was saved.");
      return;
    }

    const project = upsertProject(db, handle.rootPath);
    const id = insertMemory(db, {
      projectId: project.id,
      category: input.category,
      text: input.text,
      source: "user",
      relatedFiles: input.relatedFiles,
      confidence: input.confidence
    });
    console.log(`Saved memory record [${id}].`);
  } finally {
    db.close();
  }
}

export interface MemorySuggestInput {
  repoOverride?: string;
  note: string;
  modelOverride?: string;
}

/** Asks the model to classify a freeform note into a structured memory proposal; never saved without approval. */
export async function runMemorySuggestCommand(
  client: OllamaClient,
  config: FirebackConfig,
  input: MemorySuggestInput,
  prompt: ApprovalPrompt
): Promise<void> {
  const handle = await resolveCurrentRepository(input.repoOverride);
  const model = await resolveModel(client, config, input.modelOverride);
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    console.log("Asking the model to classify this note...\n");
    const startedAt = Date.now();
    const proposal = await generateMemoryProposal(client, model, MEMORY_SUGGEST_SYSTEM_PROMPT, `NOTE: ${input.note}`);

    console.log(
      renderMemoryProposalForConsole(proposal.category, proposal.text, proposal.relatedFiles, proposal.confidence)
    );
    const approved = await isApproved(prompt, "Save this memory? [y/n]: ");

    await appendAuditEntry(appDataDir, {
      type: "model-interaction",
      timestamp: new Date().toISOString(),
      repoPath: handle.rootPath,
      request: input.note,
      model,
      contextFiles: [],
      responseChars: JSON.stringify(proposal).length,
      durationMs: Date.now() - startedAt
    });

    if (!approved) {
      console.log("Aborted; nothing was saved.");
      return;
    }

    const project = upsertProject(db, handle.rootPath);
    const id = insertMemory(db, {
      projectId: project.id,
      category: proposal.category,
      text: proposal.text,
      source: "assistant",
      relatedFiles: proposal.relatedFiles,
      confidence: proposal.confidence
    });
    console.log(`Saved memory record [${id}].`);
  } finally {
    db.close();
  }
}

export interface MemoryListInput {
  repoOverride?: string;
  category?: MemoryCategory;
  includeInactive?: boolean;
}

export async function runMemoryListCommand(input: MemoryListInput): Promise<void> {
  const handle = await resolveCurrentRepository(input.repoOverride);
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const project = getProjectByRootPath(db, handle.rootPath);
    if (!project) {
      console.log("No memory records for this repository yet.");
      return;
    }
    const memories = listMemoriesForProject(db, project.id, {
      category: input.category,
      includeInactive: input.includeInactive
    });
    console.log(renderMemoryListForConsole(memories));
  } finally {
    db.close();
  }
}

export async function runMemoryShowCommand(id: number): Promise<void> {
  const db = await openDatabase(getAppDataDir());
  try {
    const memory = getMemory(db, id);
    if (!memory) throw new MemoryNotFoundError(id);
    console.log(renderMemoryDetailForConsole(memory));
  } finally {
    db.close();
  }
}

export interface MemoryEditInput {
  id: number;
  text?: string;
  category?: MemoryCategory;
  relatedFiles?: string[];
  confidence?: MemoryConfidence;
}

export async function runMemoryEditCommand(input: MemoryEditInput): Promise<void> {
  const db = await openDatabase(getAppDataDir());
  try {
    const existing = getMemory(db, input.id);
    if (!existing) throw new MemoryNotFoundError(input.id);

    updateMemory(db, input.id, {
      text: input.text,
      category: input.category,
      relatedFiles: input.relatedFiles,
      confidence: input.confidence
    });

    const updated = getMemory(db, input.id);
    console.log(`Updated memory [${input.id}].`);
    console.log(renderMemoryDetailForConsole(updated as NonNullable<typeof updated>));
  } finally {
    db.close();
  }
}

export async function runMemoryForgetCommand(id: number): Promise<void> {
  const db = await openDatabase(getAppDataDir());
  try {
    if (!getMemory(db, id)) throw new MemoryNotFoundError(id);
    setMemoryActive(db, id, false);
    console.log(`Memory [${id}] marked inactive (run "fireback memory reactivate ${id}" to undo).`);
  } finally {
    db.close();
  }
}

export async function runMemoryReactivateCommand(id: number): Promise<void> {
  const db = await openDatabase(getAppDataDir());
  try {
    if (!getMemory(db, id)) throw new MemoryNotFoundError(id);
    setMemoryActive(db, id, true);
    console.log(`Memory [${id}] marked active again.`);
  } finally {
    db.close();
  }
}

export async function runMemoryDeleteCommand(id: number, prompt: ApprovalPrompt): Promise<void> {
  const db = await openDatabase(getAppDataDir());
  try {
    const existing = getMemory(db, id);
    if (!existing) throw new MemoryNotFoundError(id);

    console.log(renderMemoryDetailForConsole(existing));
    if (!(await isApproved(prompt, `Permanently delete memory [${id}]? This cannot be undone. [y/n]: `))) {
      console.log("Aborted; nothing was deleted.");
      return;
    }

    deleteMemory(db, id);
    console.log(`Memory [${id}] permanently deleted.`);
  } finally {
    db.close();
  }
}

export interface MemoryExportInput {
  repoOverride?: string;
  outPath: string;
  format: "json" | "markdown";
  category?: MemoryCategory;
  includeInactive?: boolean;
}

export async function runMemoryExportCommand(input: MemoryExportInput): Promise<void> {
  const handle = await resolveCurrentRepository(input.repoOverride);
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const project = getProjectByRootPath(db, handle.rootPath);
    const memories = project
      ? listMemoriesForProject(db, project.id, { category: input.category, includeInactive: input.includeInactive })
      : [];
    const serialized = input.format === "json" ? serializeMemoriesAsJson(memories) : serializeMemoriesAsMarkdown(memories);
    await fs.writeFile(input.outPath, serialized, "utf8");
    console.log(`Exported ${memories.length} memory record(s) to: ${input.outPath}`);
  } finally {
    db.close();
  }
}

export interface MemoryImportInput {
  repoOverride?: string;
  inPath: string;
  format: "json" | "markdown";
}

export async function runMemoryImportCommand(input: MemoryImportInput, prompt: ApprovalPrompt): Promise<void> {
  const handle = await resolveCurrentRepository(input.repoOverride);
  const appDataDir = getAppDataDir();
  const db = await openDatabase(appDataDir);
  try {
    const raw = await fs.readFile(input.inPath, "utf8");
    const records = input.format === "json" ? parseMemoriesFromJson(raw) : parseMemoriesFromMarkdown(raw);

    if (records.length === 0) {
      console.log("Nothing to import; the file contained no memory records.");
      return;
    }

    console.log(`About to import ${records.length} memory record(s) into "${handle.rootPath}":`);
    for (const record of records) {
      console.log(`  - [${record.category}] ${record.text}`);
    }

    if (!(await isApproved(prompt, "Continue? [y/n]: "))) {
      console.log("Aborted; nothing was imported.");
      return;
    }

    const project = upsertProject(db, handle.rootPath);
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
    console.log(`Imported ${records.length} memory record(s).`);
  } finally {
    db.close();
  }
}
