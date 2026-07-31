import { useEffect, useState } from "react";
import type { RecentRepo, RepoSummary } from "../../../shared/ipc-types";

interface Props {
  current: RepoSummary | null;
  onOpened: (repo: RepoSummary) => void;
}

export function RepositorySelector({ current, onOpened }: Props): JSX.Element {
  const [recent, setRecent] = useState<RecentRepo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    window.fireback.listRecentRepositories().then(setRecent);
  }, [current]);

  async function openPath(path: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onOpened(await window.fireback.openRepository(path));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function pickFolder(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const summary = await window.fireback.pickAndOpenRepository();
      if (summary) onOpened(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const otherRecent = recent.filter((r) => r.rootPath !== current?.rootPath);

  return (
    <div className="repository-selector">
      <div className="repository-selector-current">
        <strong>{current ? current.rootPath : "No repository open"}</strong>
        <button onClick={() => void pickFolder()} disabled={busy}>
          Open folder...
        </button>
      </div>
      {error ? <p className="error">{error}</p> : null}
      {otherRecent.length > 0 ? (
        <ul className="recent-list">
          {otherRecent.map((r) => (
            <li key={r.rootPath}>
              <button onClick={() => void openPath(r.rootPath)} disabled={busy}>
                {r.rootPath}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
