import { useState } from "react";
import type { PlanSummary, RepoSummary } from "../../../shared/ipc-types";

interface Props {
  repo: RepoSummary;
}

export function PlanPanel({ repo }: Props): JSX.Element {
  const [task, setTask] = useState("");
  const [plan, setPlan] = useState<PlanSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate(): Promise<void> {
    const trimmed = task.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    setPlan(null);
    try {
      setPlan(await window.fireback.generatePlan(trimmed));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="plan-panel">
      <p className="panel-repo">Planning for: {repo.rootPath}</p>
      <form
        className="task-form"
        onSubmit={(e) => {
          e.preventDefault();
          void generate();
        }}
      >
        <input
          value={task}
          onChange={(e) => setTask(e.target.value)}
          placeholder="Describe a task to plan..."
          disabled={busy}
        />
        <button type="submit" disabled={busy || task.trim().length === 0}>
          {busy ? "Planning..." : "Generate Plan"}
        </button>
      </form>

      {error ? <p className="error">{error}</p> : null}

      {plan ? (
        <div className="plan-result">
          <h3>{plan.summary}</h3>
          {plan.requiresApproval ? <p className="plan-badge">Requires close review</p> : null}

          {plan.assumptions.length > 0 ? (
            <>
              <h4>Assumptions</h4>
              <ul>
                {plan.assumptions.map((assumption, index) => (
                  <li key={index}>{assumption}</li>
                ))}
              </ul>
            </>
          ) : null}

          <h4>Relevant files</h4>
          <ul>
            {plan.relevantFiles.map((file) => (
              <li key={file.path}>
                {file.path}
                {file.exists ? "" : " (new file)"} — {file.reason}
              </li>
            ))}
          </ul>

          <h4>Steps</h4>
          <ol>
            {plan.steps.map((step) => (
              <li key={step.id}>
                <p>{step.description}</p>
                {step.files.length > 0 ? (
                  <p className="plan-step-files">
                    Files: {step.files.map((f) => f.path + (f.exists ? "" : " (new)")).join(", ")}
                  </p>
                ) : null}
                {step.verification.length > 0 ? (
                  <ul className="plan-step-verification">
                    {step.verification.map((v, index) => (
                      <li key={index}>{v}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ol>

          {plan.risks.length > 0 ? (
            <>
              <h4>Risks</h4>
              <ul>
                {plan.risks.map((risk, index) => (
                  <li key={index}>{risk}</li>
                ))}
              </ul>
            </>
          ) : null}

          <p className="plan-saved">Saved to: {plan.savedPath}</p>
        </div>
      ) : null}
    </div>
  );
}
