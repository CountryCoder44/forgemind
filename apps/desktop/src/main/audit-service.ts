import type { AuditEntrySummary } from "../shared/ipc-types.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const appDataModule = import("@fireback/cli/dist/app-data.js");
const auditLogModule = import("@fireback/cli/dist/audit-log.js");

export async function listAuditEntries(limit?: number): Promise<AuditEntrySummary[]> {
  const { getAppDataDir } = await appDataModule;
  const { readAuditEntries } = await auditLogModule;
  return readAuditEntries(getAppDataDir(), limit);
}

export async function clearAudit(): Promise<void> {
  const { getAppDataDir } = await appDataModule;
  const { clearAuditLog } = await auditLogModule;
  await clearAuditLog(getAppDataDir());
}
