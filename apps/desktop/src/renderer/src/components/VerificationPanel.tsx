import { useState } from "react";
import type { RepoSummary, VerificationKind, VerificationOutcome } from "../../../shared/ipc-types";

interface Props {
  repo: RepoSummary;
}

const KINDS: VerificationKind[] = ["test", "lint", "typecheck", "build"];

function statusLabel(outcome: Extract<VerificationOutcome, { ranAt: true }>): string {
  if (outcome.timedOut) return "TIMED OUT";
  return outcome.exitCode === 0 ? "PASSED" : "FAILED";
}

function statusClass(outcome: Extract<VerificationOutcome, { ranAt: true }>): string {
  if (outcome.timedOut) return "timeout";
  return outcome.exitCode === 0 ? "pass" : "fail";
}

export function VerificationPanel({ repo }: Props): JSX.Element {
  const [results, setResults] = useState<Partial<Record<VerificationKind, VerificationOutcome>>>({});
  const [busyKind, setBusyKind] = useState<VerificationKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: VerificationKind): Promise<void> {
    if (busyKind) return;
    setBusyKind(kind);
    setError(null);
    try {
      const outcome = await window.fireback.runVerification(kind);
      setResults((prev) => ({ ...prev, [kind]: outcome }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKind(null);
    }
  }

  return (
    <div className="verification-panel">
      <p className="panel-repo">Verifying: {repo.rootPath}</p>
      <div className="verification-buttons">
        {KINDS.map((kind) => (
          <button key={kind} onClick={() => void run(kind)} disabled={busyKind !== null}>
            {busyKind === kind ? "Running..." : `Run ${kind}`}
          </button>
        ))}
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="verification-results">
        {KINDS.filter((kind) => results[kind]).map((kind) => {
          const outcome = results[kind] as VerificationOutcome;
          return (
            <div key={kind} className="verification-result">
              <h4>{kind}</h4>
              {!outcome.ranAt ? (
                <p className="verification-not-configured">{outcome.reason}</p>
              ) : (
                <>
                  <p className={`verification-status verification-status-${statusClass(outcome)}`}>
                    {statusLabel(outcome)} (exit code {outcome.exitCode ?? "null"}, {outcome.durationMs}ms)
                  </p>
                  {outcome.stdout.trim().length > 0 ? (
                    <>
                      <p className="verification-stream-label">stdout{outcome.truncatedStdout ? " (truncated)" : ""}:</p>
                      <pre className="verification-output">{outcome.stdout.trim()}</pre>
                    </>
                  ) : null}
                  {outcome.stderr.trim().length > 0 ? (
                    <>
                      <p className="verification-stream-label">stderr{outcome.truncatedStderr ? " (truncated)" : ""}:</p>
                      <pre className="verification-output">{outcome.stderr.trim()}</pre>
                    </>
                  ) : null}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
