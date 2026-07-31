import { useEffect, useState } from "react";
import {
  PERMISSION_MODES,
  PERMISSION_MODE_DESCRIPTIONS,
  PERMISSION_MODE_LABELS,
  type ModelInfo,
  type PermissionMode,
  type RepoSummary
} from "../../../shared/ipc-types";

interface Props {
  repo: RepoSummary;
  onRepoUpdated: (repo: RepoSummary) => void;
}

export function SettingsPanel({ repo, onRepoUpdated }: Props): JSX.Element {
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.fireback
      .listInstalledModels()
      .then(setModels)
      .catch((err) => setModelsError(err instanceof Error ? err.message : String(err)));
  }, []);

  async function changePermissionMode(mode: PermissionMode): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onRepoUpdated(await window.fireback.setPermissionMode(repo.rootPath, mode));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeModel(model: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onRepoUpdated(await window.fireback.setDefaultModel(repo.rootPath, model.length > 0 ? model : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-panel">
      <p className="panel-repo">Settings for: {repo.rootPath}</p>
      {error ? <p className="error">{error}</p> : null}

      <section className="settings-section">
        <h4>Permission Mode</h4>
        <select
          value={repo.permissionMode}
          onChange={(e) => void changePermissionMode(e.target.value as PermissionMode)}
          disabled={busy}
        >
          {PERMISSION_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {PERMISSION_MODE_LABELS[mode]}
            </option>
          ))}
        </select>
        <p className="settings-description">{PERMISSION_MODE_DESCRIPTIONS[repo.permissionMode]}</p>
      </section>

      <section className="settings-section">
        <h4>Model</h4>
        {modelsError ? <p className="error">{modelsError}</p> : null}
        <select
          value={repo.defaultModel ?? ""}
          onChange={(e) => void changeModel(e.target.value)}
          disabled={busy || models === null}
        >
          <option value="">(auto - configured default or single installed model)</option>
          {(models ?? []).map((model) => (
            <option key={model.name} value={model.name}>
              {model.name}
            </option>
          ))}
        </select>
      </section>
    </div>
  );
}
