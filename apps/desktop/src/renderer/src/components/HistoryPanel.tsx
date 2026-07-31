import { useEffect, useState } from "react";
import type { AuditEntrySummary } from "../../../shared/ipc-types";

function formatEntry(entry: AuditEntrySummary): { title: string; detail: string } {
  if (entry.type === "model-interaction") {
    return {
      title: `${entry.timestamp} — ${entry.model}`,
      detail: `${entry.request} (${entry.responseChars} chars, ${entry.durationMs}ms, ${entry.contextFiles.length} context file(s))`
    };
  }
  const status = entry.timedOut ? "TIMED OUT" : entry.exitCode === 0 ? "PASSED" : "FAILED";
  return {
    title: `${entry.timestamp} — ${entry.command}`,
    detail: `${status} (exit code ${entry.exitCode ?? "null"}, ${entry.durationMs}ms${entry.truncated ? ", truncated" : ""})`
  };
}

export function HistoryPanel(): JSX.Element {
  const [entries, setEntries] = useState<AuditEntrySummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh(): Promise<void> {
    try {
      const list = await window.fireback.listAuditEntries(200);
      setEntries([...list].reverse());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function clear(): Promise<void> {
    if (!window.confirm("Delete the entire audit log? This cannot be undone.")) return;
    setBusy(true);
    setError(null);
    try {
      await window.fireback.clearAudit();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="history-panel">
      <div className="history-header">
        <p className="panel-repo">Agent-run history (most recent first)</p>
        <button onClick={() => void clear()} disabled={busy || entries.length === 0}>
          Clear log
        </button>
      </div>

      {error ? <p className="error">{error}</p> : null}

      {entries.length === 0 ? (
        <p className="memory-empty">No activity recorded yet.</p>
      ) : (
        <ul className="history-list">
          {entries.map((entry, index) => {
            const { title, detail } = formatEntry(entry);
            return (
              <li key={index} className={`history-item history-item-${entry.type}`}>
                <p className="history-item-title">{title}</p>
                <p className="history-item-detail">{detail}</p>
                <p className="history-item-repo">{entry.repoPath}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
