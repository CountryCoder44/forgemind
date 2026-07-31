import { useState } from "react";
import type { ContextItemSummary, RepoSummary } from "../../../shared/ipc-types";

interface Props {
  repo: RepoSummary;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  contextUsed?: ContextItemSummary[];
  error?: string;
}

function makeRequestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function ChatPanel({ repo }: Props): JSX.Element {
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);

  async function send(): Promise<void> {
    const question = prompt.trim();
    if (!question || busy) return;

    setPrompt("");
    setBusy(true);
    setMessages((prev) => [...prev, { role: "user", content: question }, { role: "assistant", content: "" }]);

    const requestId = makeRequestId();
    const unsubscribe = window.fireback.onAskEvent((eventRequestId, event) => {
      if (eventRequestId !== requestId) return;

      setMessages((prev) => {
        const last = prev.at(-1);
        if (!last || last.role !== "assistant") return prev;

        const updated: ChatMessage =
          event.type === "context"
            ? { ...last, contextUsed: event.items }
            : event.type === "token"
              ? { ...last, content: last.content + event.content }
              : event.type === "error"
                ? { ...last, error: event.message }
                : last;

        return [...prev.slice(0, -1), updated];
      });

      if (event.type === "done" || event.type === "error") {
        setBusy(false);
        unsubscribe();
      }
    });

    await window.fireback.ask(requestId, question);
  }

  return (
    <div className="chat-panel">
      <p className="chat-panel-repo">Asking about: {repo.rootPath}</p>
      <div className="chat-panel-messages">
        {messages.map((message, index) => (
          <div key={index} className={`chat-message chat-message-${message.role}`}>
            {message.contextUsed && message.contextUsed.length > 0 ? (
              <div className="chat-context">
                Context used:
                <ul>
                  {message.contextUsed.map((item) => (
                    <li key={`${item.path}-${item.startLine}`}>
                      {item.path}:{item.startLine}-{item.endLine} — {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p>{message.content || (message.role === "assistant" && busy ? "..." : "")}</p>
            {message.error ? <p className="error">{message.error}</p> : null}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask a question about this repository..."
          disabled={busy}
        />
        <button type="submit" disabled={busy || prompt.trim().length === 0}>
          Send
        </button>
      </form>
    </div>
  );
}
