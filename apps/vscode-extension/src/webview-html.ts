function nonce(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text = "";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

export function getChatWebviewHtml(cspSource: string): string {
  const nonceValue = nonce();
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonceValue}';"
  />
  <style>
    body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 0; margin: 0; display: flex; flex-direction: column; height: 100vh; }
    #messages { flex: 1; overflow-y: auto; padding: 0.75rem; display: flex; flex-direction: column; gap: 0.75rem; }
    .message { padding: 0.5rem 0.75rem; border-radius: 0.3rem; max-width: 90%; white-space: pre-wrap; }
    .message.user { align-self: flex-end; background: var(--vscode-button-secondaryBackground, #3a3d41); }
    .message.assistant { align-self: flex-start; background: var(--vscode-editor-inactiveSelectionBackground, #2a2d2e); }
    .message.error { align-self: flex-start; color: var(--vscode-errorForeground, #f14c4c); }
    .context { font-size: 0.8em; opacity: 0.75; margin-bottom: 0.25rem; }
    form { display: flex; gap: 0.5rem; padding: 0.75rem; border-top: 1px solid var(--vscode-panel-border); }
    input { flex: 1; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, transparent); padding: 0.4rem; }
    button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.4rem 0.8rem; cursor: pointer; }
    button:disabled { opacity: 0.6; cursor: default; }
  </style>
</head>
<body>
  <div id="messages"></div>
  <form id="form">
    <input id="input" placeholder="Ask a question about this repository..." autocomplete="off" />
    <button id="send" type="submit">Send</button>
  </form>
  <script nonce="${nonceValue}">
    const vscodeApi = acquireVsCodeApi();
    const messagesEl = document.getElementById("messages");
    const formEl = document.getElementById("form");
    const inputEl = document.getElementById("input");
    const sendEl = document.getElementById("send");
    let currentAssistantEl = null;

    function addMessage(role, text) {
      const el = document.createElement("div");
      el.className = "message " + role;
      el.textContent = text;
      messagesEl.appendChild(el);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      return el;
    }

    function setBusy(busy) {
      inputEl.disabled = busy;
      sendEl.disabled = busy;
    }

    formEl.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = inputEl.value.trim();
      if (!text) return;
      inputEl.value = "";
      // Render immediately rather than waiting on a round trip through the host - the host-initiated
      // "userMessage" event below is only used when a command (e.g. "Explain code") starts the turn.
      addMessage("user", text);
      currentAssistantEl = addMessage("assistant", "");
      setBusy(true);
      vscodeApi.postMessage({ type: "ask", text });
    });

    window.addEventListener("message", (event) => {
      const message = event.data;
      if (message.type === "userMessage") {
        addMessage("user", message.text);
        currentAssistantEl = addMessage("assistant", "");
        setBusy(true);
      } else if (message.type === "context") {
        if (currentAssistantEl && message.items && message.items.length > 0) {
          const ctx = document.createElement("div");
          ctx.className = "context";
          ctx.textContent = "Context: " + message.items.map((i) => i.path + ":" + i.startLine + "-" + i.endLine).join(", ");
          currentAssistantEl.parentElement.insertBefore(ctx, currentAssistantEl);
        }
      } else if (message.type === "token") {
        if (currentAssistantEl) currentAssistantEl.textContent += message.content;
        messagesEl.scrollTop = messagesEl.scrollHeight;
      } else if (message.type === "done") {
        setBusy(false);
      } else if (message.type === "error") {
        addMessage("error", message.message);
        setBusy(false);
      }
    });
  </script>
</body>
</html>`;
}
