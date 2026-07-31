import { useState } from "react";
import {
  hasPermission,
  type ApplySummary,
  type ApprovedPatch,
  type PatchProposalSummary,
  type PatchSummary,
  type RepoSummary
} from "../../../shared/ipc-types";
import { DiffView } from "./DiffView";

interface Props {
  repo: RepoSummary;
}

function patchKey(patch: PatchSummary, index: number): string {
  return `${patch.path}-${index}`;
}

export function PatchReviewPanel({ repo }: Props): JSX.Element {
  const [task, setTask] = useState("");
  const [proposal, setProposal] = useState<PatchProposalSummary | null>(null);
  const [approvedKeys, setApprovedKeys] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applyResult, setApplyResult] = useState<ApplySummary | null>(null);

  async function propose(): Promise<void> {
    const trimmed = task.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    setProposal(null);
    setApplyResult(null);
    setApprovedKeys(new Set());
    try {
      setProposal(await window.fireback.proposePatch(trimmed));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function toggle(key: string): void {
    setApprovedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  const canApply = hasPermission(repo.permissionMode, "approved-editing");

  async function applySelected(): Promise<void> {
    if (!proposal || approvedKeys.size === 0 || busy || !canApply) return;
    setBusy(true);
    setError(null);
    try {
      const toApply: ApprovedPatch[] = proposal.patches
        .map((patch, index) => ({ patch, key: patchKey(patch, index) }))
        .filter(({ key, patch }) => approvedKeys.has(key) && patch.status === "valid" && patch.diff !== undefined)
        .map(({ patch }) => ({
          path: patch.path,
          originalExcerpt: patch.originalExcerpt,
          replacementExcerpt: patch.replacementExcerpt,
          explanation: patch.explanation,
          confidence: patch.confidence,
          diff: patch.diff as string
        }));

      setApplyResult(
        await window.fireback.applyPatches(proposal.repoPath, task, proposal.model, proposal.summary, toApply)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="patch-review-panel">
      <p className="panel-repo">Proposing patches for: {repo.rootPath}</p>
      <form
        className="task-form"
        onSubmit={(e) => {
          e.preventDefault();
          void propose();
        }}
      >
        <input
          value={task}
          onChange={(e) => setTask(e.target.value)}
          placeholder="Describe the change to make..."
          disabled={busy}
        />
        <button type="submit" disabled={busy || task.trim().length === 0}>
          {busy ? "Working..." : "Propose Patches"}
        </button>
      </form>

      {error ? <p className="error">{error}</p> : null}

      {proposal ? (
        <div className="patch-proposal">
          <p className="patch-summary">{proposal.summary}</p>
          <ul className="patch-list">
            {proposal.patches.map((patch, index) => {
              const key = patchKey(patch, index);
              return (
                <li key={key} className={`patch-item patch-item-${patch.status}`}>
                  <div className="patch-item-header">
                    {patch.status === "valid" ? (
                      <label>
                        <input type="checkbox" checked={approvedKeys.has(key)} onChange={() => toggle(key)} />
                        {patch.path} [{patch.confidence}]
                      </label>
                    ) : (
                      <span>
                        {patch.path} — not applicable ({patch.status})
                      </span>
                    )}
                  </div>
                  <p className="patch-item-explanation">{patch.explanation}</p>
                  {patch.status === "valid" ? (
                    <DiffView diff={patch.diff ?? ""} />
                  ) : (
                    <p className="patch-item-reason">{patch.reason}</p>
                  )}
                </li>
              );
            })}
          </ul>
          <button onClick={() => void applySelected()} disabled={busy || approvedKeys.size === 0 || !canApply}>
            Apply {approvedKeys.size > 0 ? `${approvedKeys.size} ` : ""}
            Selected Patch{approvedKeys.size === 1 ? "" : "es"}
          </button>
          {!canApply ? (
            <p className="permission-note">
              Applying patches requires "Approved Editing" mode or higher - change it in the Settings tab.
            </p>
          ) : null}
        </div>
      ) : null}

      {applyResult ? (
        <div className="apply-result">
          {applyResult.discardedEmpty ? (
            <p>None of the selected patches were still valid; nothing was applied.</p>
          ) : (
            <>
              <p>
                Applied {applyResult.appliedPaths.length} file(s) to session {applyResult.sessionId}, branch &quot;
                {applyResult.branchName}&quot;.
              </p>
              <p className="apply-result-path">{applyResult.worktreePath}</p>
              {applyResult.finalDiff ? <DiffView diff={applyResult.finalDiff} /> : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
