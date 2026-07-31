import { getAppDataDir } from "../app-data.js";
import { clearAuditLog, readAuditEntries, type AuditEntry } from "../audit-log.js";

function printEntry(entry: AuditEntry): void {
  console.log(`[${entry.timestamp}] ${entry.repoPath}`);
  if (entry.type === "command-execution") {
    const status = entry.timedOut ? "timed out" : entry.exitCode === 0 ? "passed" : `exit code ${entry.exitCode}`;
    console.log(`  command: ${entry.command} (${status}, ${entry.durationMs}ms)${entry.truncated ? " [output truncated]" : ""}`);
    return;
  }
  console.log(`  model: ${entry.model}, duration: ${entry.durationMs}ms, response: ${entry.responseChars} chars`);
  console.log(`  request: ${entry.request}`);
  console.log(`  context files: ${entry.contextFiles.map((f) => f.path).join(", ") || "(none)"}`);
}

export async function runAuditCommand(action: "show" | "clear", limit: number): Promise<void> {
  const appDataDir = getAppDataDir();
  if (action === "clear") {
    await clearAuditLog(appDataDir);
    console.log("Audit log cleared.");
    return;
  }

  const entries = await readAuditEntries(appDataDir, limit);
  if (entries.length === 0) {
    console.log("No audit entries recorded yet.");
    return;
  }
  for (const entry of entries) {
    printEntry(entry);
  }
}
