import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { emitAskEvent, installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { RepoSummary } from "../../../shared/ipc-types";
import { ChatPanel } from "./ChatPanel";

const REPO: RepoSummary = {
  rootPath: "C:\\Projects\\ChromiTap",
  fileCount: 2,
  directoryCount: 1,
  truncated: false,
  permissionMode: "explain-only"
};

function getRequestId(api: ReturnType<typeof installFakeFirebackApi>): string {
  const askMock = api.ask as unknown as { mock: { calls: [string, string][] } };
  const [requestId] = askMock.mock.calls[0] ?? [];
  if (!requestId) throw new Error("api.ask was not called");
  return requestId;
}

describe("ChatPanel", () => {
  it("sends the prompt, streams context and tokens, and re-enables the form when done", async () => {
    const api = installFakeFirebackApi();
    render(<ChatPanel repo={REPO} />);

    fireEvent.change(screen.getByPlaceholderText("Ask a question about this repository..."), {
      target: { value: "Where is auth handled?" }
    });
    fireEvent.click(screen.getByText("Send"));

    await waitFor(() => expect(api.ask).toHaveBeenCalledTimes(1));
    const requestId = getRequestId(api);

    expect(screen.getByText("Where is auth handled?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Ask a question about this repository...")).toBeDisabled();

    emitAskEvent(api, requestId, {
      type: "context",
      items: [{ path: "src/auth.ts", startLine: 1, endLine: 5, reason: "keyword match" }]
    });
    await waitFor(() => expect(screen.getByText(/src\/auth\.ts:1-5/)).toBeInTheDocument());

    emitAskEvent(api, requestId, { type: "token", content: "It's in " });
    emitAskEvent(api, requestId, { type: "token", content: "src/auth.ts." });
    await waitFor(() => expect(screen.getByText("It's in src/auth.ts.")).toBeInTheDocument());

    emitAskEvent(api, requestId, { type: "done", model: "test-model", responseChars: 20, durationMs: 100 });
    await waitFor(() => expect(screen.getByPlaceholderText("Ask a question about this repository...")).not.toBeDisabled());
  });

  it("shows an error message when the ask stream reports one", async () => {
    const api = installFakeFirebackApi();
    render(<ChatPanel repo={REPO} />);

    fireEvent.change(screen.getByPlaceholderText("Ask a question about this repository..."), {
      target: { value: "hello" }
    });
    fireEvent.click(screen.getByText("Send"));

    await waitFor(() => expect(api.ask).toHaveBeenCalledTimes(1));
    const requestId = getRequestId(api);

    emitAskEvent(api, requestId, { type: "error", message: "Could not connect to Ollama" });
    await waitFor(() => expect(screen.getByText("Could not connect to Ollama")).toBeInTheDocument());
  });

  it("does not submit an empty prompt", () => {
    const api = installFakeFirebackApi();
    render(<ChatPanel repo={REPO} />);
    expect(screen.getByText("Send")).toBeDisabled();
    expect(api.ask).not.toHaveBeenCalled();
  });
});
