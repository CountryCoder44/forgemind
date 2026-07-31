export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    root_path TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    last_opened_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    relative_path TEXT NOT NULL,
    language TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    modified_at REAL NOT NULL,
    indexed_at TEXT NOT NULL,
    UNIQUE (project_id, relative_path)
  )`,
  `CREATE TABLE IF NOT EXISTS symbols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    start_line INTEGER NOT NULL,
    end_line INTEGER NOT NULL,
    signature TEXT NOT NULL,
    exported INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_symbols_file_id ON symbols(file_id)`,
  `CREATE TABLE IF NOT EXISTS imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    specifier TEXT NOT NULL,
    is_relative INTEGER NOT NULL,
    line_number INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_imports_file_id ON imports(file_id)`,
  `CREATE TABLE IF NOT EXISTS embeddings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    chunk_start_line INTEGER NOT NULL,
    chunk_end_line INTEGER NOT NULL,
    chunk_kind TEXT NOT NULL,
    chunk_label TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    model TEXT NOT NULL,
    vector BLOB NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_embeddings_file_id ON embeddings(file_id)`,
  `CREATE TABLE IF NOT EXISTS apply_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    repo_path TEXT NOT NULL,
    worktree_path TEXT NOT NULL,
    branch_name TEXT NOT NULL,
    base_commit TEXT NOT NULL,
    commit_sha TEXT NOT NULL,
    files_changed INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_apply_sessions_project_id ON apply_sessions(project_id)`,
  `CREATE TABLE IF NOT EXISTS memories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    category TEXT NOT NULL,
    text TEXT NOT NULL,
    source TEXT NOT NULL,
    related_files TEXT,
    confidence TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_memories_project_id ON memories(project_id)`
];

/**
 * Additive, idempotent column migrations for tables created by earlier Fireback versions.
 * Kept separate from SCHEMA_STATEMENTS because `CREATE TABLE IF NOT EXISTS` never alters
 * a table that already exists - new columns on existing tables need an explicit ALTER TABLE.
 */
export const COLUMN_MIGRATIONS = [
  { table: "files", column: "embedded_content_hash", definition: "TEXT" },
  { table: "projects", column: "default_model", definition: "TEXT" },
  { table: "projects", column: "permission_mode", definition: "TEXT NOT NULL DEFAULT 'explain-only'" }
];
