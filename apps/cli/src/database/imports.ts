import type { FirebackDatabase } from "./connection.js";

export interface ImportInput {
  specifier: string;
  isRelative: boolean;
  lineNumber: number;
}

export function replaceImportsForFile(db: FirebackDatabase, fileId: number, imports: ImportInput[]): void {
  const deleteExisting = db.prepare(`DELETE FROM imports WHERE file_id = ?`);
  const insert = db.prepare(
    `INSERT INTO imports (file_id, specifier, is_relative, line_number)
     VALUES (@fileId, @specifier, @isRelative, @lineNumber)`
  );
  const run = db.transaction((rows: ImportInput[]) => {
    deleteExisting.run(fileId);
    for (const row of rows) {
      insert.run({ ...row, fileId, isRelative: row.isRelative ? 1 : 0 });
    }
  });
  run(imports);
}
