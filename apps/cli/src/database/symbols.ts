import type { FirebackDatabase } from "./connection.js";
import type { SymbolRow } from "./types.js";

export interface SymbolInput {
  name: string;
  kind: string;
  startLine: number;
  endLine: number;
  signature: string;
  exported: boolean;
}

interface RawSymbolRow {
  id: number;
  file_id: number;
  name: string;
  kind: string;
  start_line: number;
  end_line: number;
  signature: string;
  exported: number;
}

function toSymbolRow(raw: RawSymbolRow): SymbolRow {
  return {
    id: raw.id,
    fileId: raw.file_id,
    name: raw.name,
    kind: raw.kind,
    startLine: raw.start_line,
    endLine: raw.end_line,
    signature: raw.signature,
    exported: raw.exported === 1
  };
}

export function listSymbolsForFile(db: FirebackDatabase, fileId: number): SymbolRow[] {
  const rows = db.prepare(`SELECT * FROM symbols WHERE file_id = ?`).all(fileId) as RawSymbolRow[];
  return rows.map(toSymbolRow);
}

export function replaceSymbolsForFile(db: FirebackDatabase, fileId: number, symbols: SymbolInput[]): void {
  const deleteExisting = db.prepare(`DELETE FROM symbols WHERE file_id = ?`);
  const insert = db.prepare(
    `INSERT INTO symbols (file_id, name, kind, start_line, end_line, signature, exported)
     VALUES (@fileId, @name, @kind, @startLine, @endLine, @signature, @exported)`
  );
  const run = db.transaction((rows: SymbolInput[]) => {
    deleteExisting.run(fileId);
    for (const row of rows) {
      insert.run({ ...row, fileId, exported: row.exported ? 1 : 0 });
    }
  });
  run(symbols);
}
