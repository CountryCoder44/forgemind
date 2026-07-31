import { useEffect, useState } from "react";
import {
  MEMORY_CATEGORIES,
  type MemoryCategory,
  type MemoryConfidence,
  type MemoryImportPreview,
  type MemoryProposalSummary,
  type MemorySummary,
  type RepoSummary
} from "../../../shared/ipc-types";

interface Props {
  repo: RepoSummary;
}

function parseRelatedFiles(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function EditMemoryForm({
  memory,
  onSaved,
  onCancel
}: {
  memory: MemorySummary;
  onSaved: (updated: MemorySummary) => void;
  onCancel: () => void;
}): JSX.Element {
  const [text, setText] = useState(memory.text);
  const [category, setCategory] = useState<MemoryCategory>(memory.category);
  const [confidence, setConfidence] = useState<MemoryConfidence | "">(memory.confidence ?? "");
  const [relatedFiles, setRelatedFiles] = useState(memory.relatedFiles.join(", "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const updated = await window.fireback.editMemory(memory.id, {
        text,
        category,
        confidence: confidence === "" ? undefined : confidence,
        relatedFiles: parseRelatedFiles(relatedFiles)
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="memory-edit-form">
      <textarea value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
      <div className="memory-edit-row">
        <select value={category} onChange={(e) => setCategory(e.target.value as MemoryCategory)} disabled={busy}>
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={confidence} onChange={(e) => setConfidence(e.target.value as MemoryConfidence | "")} disabled={busy}>
          <option value="">(no confidence)</option>
          <option value="high">high</option>
          <option value="medium">medium</option>
          <option value="low">low</option>
        </select>
      </div>
      <input
        value={relatedFiles}
        onChange={(e) => setRelatedFiles(e.target.value)}
        placeholder="Related files (comma-separated)"
        disabled={busy}
      />
      {error ? <p className="error">{error}</p> : null}
      <div className="memory-edit-actions">
        <button onClick={() => void save()} disabled={busy || text.trim().length === 0}>
          Save
        </button>
        <button onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function MemoryPanel({ repo }: Props): JSX.Element {
  const [memories, setMemories] = useState<MemorySummary[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<MemoryCategory | "all">("all");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [addCategory, setAddCategory] = useState<MemoryCategory>(MEMORY_CATEGORIES[0]);
  const [addText, setAddText] = useState("");

  const [note, setNote] = useState("");
  const [suggestion, setSuggestion] = useState<MemoryProposalSummary | null>(null);
  const [suggestBusy, setSuggestBusy] = useState(false);

  const [importPreview, setImportPreview] = useState<MemoryImportPreview | null>(null);

  async function refresh(): Promise<void> {
    const list = await window.fireback.listMemories(
      repo.rootPath,
      categoryFilter === "all" ? undefined : categoryFilter,
      includeInactive
    );
    setMemories(list);
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo.rootPath, categoryFilter, includeInactive]);

  async function addDirect(): Promise<void> {
    const trimmed = addText.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await window.fireback.addMemory(repo.rootPath, { category: addCategory, text: trimmed });
      setAddText("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function suggest(): Promise<void> {
    const trimmed = note.trim();
    if (!trimmed || suggestBusy) return;
    setSuggestBusy(true);
    setError(null);
    setSuggestion(null);
    try {
      setSuggestion(await window.fireback.suggestMemory(repo.rootPath, trimmed));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSuggestBusy(false);
    }
  }

  async function approveSuggestion(): Promise<void> {
    if (!suggestion) return;
    setBusy(true);
    setError(null);
    try {
      await window.fireback.saveSuggestedMemory(repo.rootPath, suggestion);
      setSuggestion(null);
      setNote("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(memory: MemorySummary): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await window.fireback.setMemoryActive(memory.id, !memory.active);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(memory: MemorySummary): Promise<void> {
    if (!window.confirm(`Permanently delete this memory? This cannot be undone.\n\n"${memory.text}"`)) return;
    setBusy(true);
    setError(null);
    try {
      await window.fireback.deleteMemory(memory.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function doExport(format: "json" | "markdown"): Promise<void> {
    setError(null);
    try {
      const result = await window.fireback.exportMemories(repo.rootPath, format);
      if (result) window.alert(`Exported ${result.count} record(s) to:\n${result.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function startImport(): Promise<void> {
    setError(null);
    try {
      setImportPreview(await window.fireback.previewMemoryImport());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function confirmImport(): Promise<void> {
    if (!importPreview) return;
    setBusy(true);
    setError(null);
    try {
      await window.fireback.confirmMemoryImport(repo.rootPath, importPreview.records);
      setImportPreview(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="memory-panel">
      <p className="panel-repo">Project memory for: {repo.rootPath}</p>
      {error ? <p className="error">{error}</p> : null}

      <section className="settings-section">
        <h4>Filter</h4>
        <div className="memory-filter-row">
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value as MemoryCategory | "all")}>
            <option value="all">All categories</option>
            {MEMORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <label>
            <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
            Include forgotten
          </label>
        </div>
      </section>

      <section className="settings-section">
        <h4>Records</h4>
        {memories.length === 0 ? (
          <p className="memory-empty">No memory records found.</p>
        ) : (
          <ul className="memory-list">
            {memories.map((memory) =>
              editingId === memory.id ? (
                <li key={memory.id} className="memory-item">
                  <EditMemoryForm
                    memory={memory}
                    onSaved={() => {
                      setEditingId(null);
                      void refresh();
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                </li>
              ) : (
                <li key={memory.id} className={memory.active ? "memory-item" : "memory-item memory-item-inactive"}>
                  <div className="memory-item-header">
                    [{memory.category}] {memory.active ? "" : "(inactive) "}
                    {memory.confidence ? `(${memory.confidence} confidence) ` : ""}
                    source: {memory.source}
                  </div>
                  <p className="memory-item-text">{memory.text}</p>
                  {memory.relatedFiles.length > 0 ? (
                    <p className="memory-item-files">Related: {memory.relatedFiles.join(", ")}</p>
                  ) : null}
                  <div className="memory-item-actions">
                    <button onClick={() => setEditingId(memory.id)} disabled={busy}>
                      Edit
                    </button>
                    <button onClick={() => void toggleActive(memory)} disabled={busy}>
                      {memory.active ? "Forget" : "Reactivate"}
                    </button>
                    <button onClick={() => void remove(memory)} disabled={busy}>
                      Delete
                    </button>
                  </div>
                </li>
              )
            )}
          </ul>
        )}
      </section>

      <section className="settings-section">
        <h4>Add a memory</h4>
        <div className="memory-add-row">
          <select value={addCategory} onChange={(e) => setAddCategory(e.target.value as MemoryCategory)} disabled={busy}>
            {MEMORY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            value={addText}
            onChange={(e) => setAddText(e.target.value)}
            placeholder="A fact or rule to remember..."
            disabled={busy}
          />
          <button onClick={() => void addDirect()} disabled={busy || addText.trim().length === 0}>
            Add
          </button>
        </div>
      </section>

      <section className="settings-section">
        <h4>Suggest from a note</h4>
        <div className="memory-add-row">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Describe what to remember in your own words..."
            disabled={suggestBusy}
          />
          <button onClick={() => void suggest()} disabled={suggestBusy || note.trim().length === 0}>
            {suggestBusy ? "Asking..." : "Suggest"}
          </button>
        </div>
        {suggestion ? (
          <div className="memory-suggestion">
            <p>
              [{suggestion.category}] {suggestion.text}
              {suggestion.confidence ? ` (${suggestion.confidence} confidence)` : ""}
            </p>
            <button onClick={() => void approveSuggestion()} disabled={busy}>
              Save this memory
            </button>
            <button onClick={() => setSuggestion(null)} disabled={busy}>
              Discard
            </button>
          </div>
        ) : null}
      </section>

      <section className="settings-section">
        <h4>Import / Export</h4>
        <div className="memory-import-export-row">
          <button onClick={() => void doExport("json")}>Export as JSON...</button>
          <button onClick={() => void doExport("markdown")}>Export as Markdown...</button>
          <button onClick={() => void startImport()}>Import from file...</button>
        </div>
        {importPreview ? (
          <div className="memory-import-preview">
            <p>
              About to import {importPreview.records.length} record(s) from {importPreview.path}:
            </p>
            <ul>
              {importPreview.records.map((record, index) => (
                <li key={index}>
                  [{record.category}] {record.text}
                </li>
              ))}
            </ul>
            <button onClick={() => void confirmImport()} disabled={busy}>
              Confirm Import
            </button>
            <button onClick={() => setImportPreview(null)} disabled={busy}>
              Cancel
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
