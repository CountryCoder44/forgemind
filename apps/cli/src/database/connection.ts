import { promises as fs } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { COLUMN_MIGRATIONS, SCHEMA_STATEMENTS } from "./schema.js";

export type FirebackDatabase = Database.Database;

interface TableInfoRow {
  name: string;
}

function applyColumnMigrations(db: FirebackDatabase): void {
  for (const migration of COLUMN_MIGRATIONS) {
    const columns = db.pragma(`table_info(${migration.table})`) as TableInfoRow[];
    const alreadyExists = columns.some((c) => c.name === migration.column);
    if (!alreadyExists) {
      db.exec(`ALTER TABLE ${migration.table} ADD COLUMN ${migration.column} ${migration.definition}`);
    }
  }
}

export async function openDatabase(appDataDir: string): Promise<FirebackDatabase> {
  await fs.mkdir(appDataDir, { recursive: true });
  const db = new Database(path.join(appDataDir, "fireback.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  for (const statement of SCHEMA_STATEMENTS) {
    db.exec(statement);
  }
  applyColumnMigrations(db);
  return db;
}
