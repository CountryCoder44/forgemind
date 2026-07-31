import { useEffect, useState } from "react";
import { hasPermission, type PermissionMode, type RepoSummary } from "../../shared/ipc-types";
import { ChatPanel } from "./components/ChatPanel";
import { HistoryPanel } from "./components/HistoryPanel";
import { MemoryPanel } from "./components/MemoryPanel";
import { PatchReviewPanel } from "./components/PatchReviewPanel";
import { PlanPanel } from "./components/PlanPanel";
import { RepositorySelector } from "./components/RepositorySelector";
import { SettingsPanel } from "./components/SettingsPanel";
import { VerificationPanel } from "./components/VerificationPanel";

type Tab = "chat" | "plan" | "patch" | "verify" | "memory" | "history" | "settings";

interface TabDef {
  id: Tab;
  label: string;
  /** undefined = always visible - Chat/Memory/History/Settings are reachable regardless of mode. */
  requires?: PermissionMode;
}

const TABS: TabDef[] = [
  { id: "chat", label: "Chat" },
  { id: "plan", label: "Plan", requires: "plan-only" },
  { id: "patch", label: "Patches", requires: "suggest-changes" },
  { id: "verify", label: "Verify", requires: "suggest-changes" },
  { id: "memory", label: "Memory" },
  { id: "history", label: "History" },
  { id: "settings", label: "Settings" }
];

export function App(): JSX.Element {
  const [repo, setRepo] = useState<RepoSummary | null>(null);
  const [loadingCurrent, setLoadingCurrent] = useState(true);
  const [tab, setTab] = useState<Tab>("chat");

  useEffect(() => {
    window.fireback
      .getCurrentRepository()
      .then(setRepo)
      .finally(() => setLoadingCurrent(false));
  }, []);

  const visibleTabs = repo ? TABS.filter((t) => !t.requires || hasPermission(repo.permissionMode, t.requires)) : [];

  useEffect(() => {
    if (repo && !visibleTabs.some((t) => t.id === tab)) {
      setTab("chat");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo?.permissionMode]);

  return (
    <div className="app">
      <RepositorySelector current={repo} onOpened={setRepo} />
      {loadingCurrent ? null : repo ? (
        <>
          <nav className="tab-bar">
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                className={t.id === tab ? "tab-button tab-button-active" : "tab-button"}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="tab-content">
            {tab === "chat" ? <ChatPanel repo={repo} /> : null}
            {tab === "plan" ? <PlanPanel repo={repo} /> : null}
            {tab === "patch" ? <PatchReviewPanel repo={repo} /> : null}
            {tab === "verify" ? <VerificationPanel repo={repo} /> : null}
            {tab === "memory" ? <MemoryPanel repo={repo} /> : null}
            {tab === "history" ? <HistoryPanel /> : null}
            {tab === "settings" ? <SettingsPanel repo={repo} onRepoUpdated={setRepo} /> : null}
          </div>
        </>
      ) : (
        <p className="empty-state">Open a repository to get started.</p>
      )}
    </div>
  );
}
