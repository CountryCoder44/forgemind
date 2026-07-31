import { beforeEach, describe, expect, it, vi } from "vitest";

const showWarningMessage = vi.fn();
const getSelectionContext = vi.fn();
const askWithLabel = vi.fn();
const reveal = vi.fn(() => ({ askWithLabel }));

vi.mock("vscode", () => ({
  window: { showWarningMessage }
}));
vi.mock("../chat-panel.js", () => ({ ChatPanel: { reveal } }));
vi.mock("../selection.js", () => ({ getSelectionContext }));

describe("explainCode", () => {
  beforeEach(() => {
    showWarningMessage.mockClear();
    getSelectionContext.mockReset();
    askWithLabel.mockClear();
    reveal.mockClear();
  });

  it("warns and stops when there's no selection", async () => {
    getSelectionContext.mockReturnValue(undefined);
    const { explainCode } = await import("./explain-code.js");
    await explainCode();

    expect(showWarningMessage).toHaveBeenCalled();
    expect(reveal).not.toHaveBeenCalled();
  });

  it("reveals the chat panel and asks with the selection as explicit context", async () => {
    const context = { path: "src/a.ts", startLine: 4, endLine: 6, content: "some code" };
    getSelectionContext.mockReturnValue({ repoPath: "/repo", context });

    const { explainCode } = await import("./explain-code.js");
    await explainCode();

    expect(reveal).toHaveBeenCalledTimes(1);
    expect(askWithLabel).toHaveBeenCalledWith(
      expect.stringContaining("src/a.ts:4-6"),
      expect.any(String),
      [context]
    );
  });
});
