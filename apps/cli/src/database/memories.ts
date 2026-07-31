import type { FirebackDatabase } from "./connection.js";

/** Fixed vocabulary from the project spec - kept as a DB-layer union, same pattern as ApplySessionStatus. */
export const MEMORY_CATEGORIES = [
  "product-requirements",
  "architecture-decisions",
  "coding-conventions",
  "security-rules",
  "naming-conventions",
  "testing-requirements",
  "important-file-locations",
  "rejected-approaches",
  "user-preferences",
  "known-technical-debt"
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export type MemoryConfidence = "high" | "medium" | "low";

export interface MemoryRow {
  id: number;
  projectId: number;
  category: MemoryCategory;
  text: string;
  /** Free-text provenance, e.g. "user", "assistant", "import" - not a fixed enum since new sources may appear later. */
  source: string;
  relatedFiles: string[];
  confidence?: MemoryConfidence;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InsertMemoryInput {
  projectId: number;
  category: MemoryCategory;
  text: string;
  source: string;
  relatedFiles?: string[];
  confidence?: MemoryConfidence;
}

export interface UpdateMemoryInput {
  category?: MemoryCategory;
  text?: string;
  relatedFiles?: string[];
  confidence?: MemoryConfidence;
}

export interface ListMemoriesOptions {
  category?: MemoryCategory;
  includeInactive?: boolean;
}

interface RawMemoryRow {
  id: number;
  project_id: number;
  category: string;
  text: string;
  source: string;
  related_files: string | null;
  confidence: string | null;
  active: number;
  created_at: string;
  updated_at: string;
}

function toMemoryRow(raw: RawMemoryRow): MemoryRow {
  return {
    id: raw.id,
    projectId: raw.project_id,
    category: raw.category as MemoryCategory,
    text: raw.text,
    source: raw.source,
    relatedFiles: raw.related_files ? (JSON.parse(raw.related_files) as string[]) : [],
    confidence: (raw.confidence as MemoryConfidence | null) ?? undefined,
    active: raw.active === 1,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at
  };
}

export function insertMemory(db: FirebackDatabase, input: InsertMemoryInput): number {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO memories (project_id, category, text, source, related_files, confidence, active, created_at, updated_at)
       VALUES (@projectId, @category, @text, @source, @relatedFiles, @confidence, 1, @now, @now)`
    )
    .run({
      projectId: input.projectId,
      category: input.category,
      text: input.text,
      source: input.source,
      relatedFiles: input.relatedFiles && input.relatedFiles.length > 0 ? JSON.stringify(input.relatedFiles) : null,
      confidence: input.confidence ?? null,
      now
    });
  return Number(result.lastInsertRowid);
}

export function getMemory(db: FirebackDatabase, id: number): MemoryRow | undefined {
  const row = db.prepare(`SELECT * FROM memories WHERE id = ?`).get(id) as RawMemoryRow | undefined;
  return row ? toMemoryRow(row) : undefined;
}

export function listMemoriesForProject(
  db: FirebackDatabase,
  projectId: number,
  options: ListMemoriesOptions = {}
): MemoryRow[] {
  const conditions = ["project_id = ?"];
  const params: unknown[] = [projectId];
  if (!options.includeInactive) {
    conditions.push("active = 1");
  }
  if (options.category) {
    conditions.push("category = ?");
    params.push(options.category);
  }
  const rows = db
    .prepare(`SELECT * FROM memories WHERE ${conditions.join(" AND ")} ORDER BY category, created_at`)
    .all(...params) as RawMemoryRow[];
  return rows.map(toMemoryRow);
}

export function updateMemory(db: FirebackDatabase, id: number, input: UpdateMemoryInput): void {
  const sets: string[] = [];
  const params: Record<string, unknown> = { id };

  if (input.category !== undefined) {
    sets.push("category = @category");
    params.category = input.category;
  }
  if (input.text !== undefined) {
    sets.push("text = @text");
    params.text = input.text;
  }
  if (input.relatedFiles !== undefined) {
    sets.push("related_files = @relatedFiles");
    params.relatedFiles = input.relatedFiles.length > 0 ? JSON.stringify(input.relatedFiles) : null;
  }
  if (input.confidence !== undefined) {
    sets.push("confidence = @confidence");
    params.confidence = input.confidence;
  }
  if (sets.length === 0) return;

  sets.push("updated_at = @updatedAt");
  params.updatedAt = new Date().toISOString();

  db.prepare(`UPDATE memories SET ${sets.join(", ")} WHERE id = @id`).run(params);
}

export function setMemoryActive(db: FirebackDatabase, id: number, active: boolean): void {
  db.prepare(`UPDATE memories SET active = ?, updated_at = ? WHERE id = ?`).run(
    active ? 1 : 0,
    new Date().toISOString(),
    id
  );
}

export function deleteMemory(db: FirebackDatabase, id: number): void {
  db.prepare(`DELETE FROM memories WHERE id = ?`).run(id);
}
