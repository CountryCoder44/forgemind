export { openDatabase, type FirebackDatabase } from "./connection.js";
export {
  upsertProject,
  getProjectByRootPath,
  listRecentProjects,
  setProjectDefaultModel,
  setProjectPermissionMode
} from "./projects.js";
export {
  listFileRows,
  upsertFileRow,
  touchFileRow,
  markFileEmbedded,
  deleteFileRow,
  getIndexStats,
  type UpsertFileInput,
  type IndexStats
} from "./files.js";
export { replaceSymbolsForFile, listSymbolsForFile, type SymbolInput } from "./symbols.js";
export { replaceImportsForFile, type ImportInput } from "./imports.js";
export {
  replaceEmbeddingsForFile,
  listEmbeddingsForProject,
  countEmbeddingsForProject,
  type EmbeddingInput
} from "./embeddings.js";
export {
  insertApplySession,
  getApplySession,
  listOpenApplySessions,
  markSessionDiscarded,
  recordSessionRepair,
  type ApplySessionRow,
  type ApplySessionStatus,
  type InsertApplySessionInput
} from "./apply-sessions.js";
export {
  MEMORY_CATEGORIES,
  insertMemory,
  getMemory,
  listMemoriesForProject,
  updateMemory,
  setMemoryActive,
  deleteMemory,
  type MemoryRow,
  type MemoryCategory,
  type MemoryConfidence,
  type InsertMemoryInput,
  type UpdateMemoryInput,
  type ListMemoriesOptions
} from "./memories.js";
export * from "./types.js";
