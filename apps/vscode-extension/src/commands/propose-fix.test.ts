import { beforeEach, describe, expect, it, vi } from "vitest";

const showWarningMessage = vi.fn();
const showErrorMessage = vi.fn();
const showInputBox = vi.fn();
const withProgress = vi.fn((_opts: unknown, task: () => unknown) => task());
const getSelectionContext = vi.fn();
const buildClient = vi.fn();
const proposePatch = vi.fn();
const reviewAndApplyPatches = vi.fn();
const setAgentStatus = vi.fn();
const setErrorStatus = vi.fn();
const setIdleStatus = vi.fn();

vi.mock("vscode", () => ({
  window: { showWarningMessage, showErrorMessage, showInputBox, withProgress },
  ProgressLocation: { Notification: 15 }
}));
vi.mock("../services/client.js", () => ({ buildClient }));
vi.mock("../services/patch-service.js", () => ({ proposePatch }));
vi.mock("../review-and-apply.js", () => ({ reviewAndApplyPatches }));
vi.mock("../selection.js", () => ({ getSelectionContext }));
vi.mock("../status-bar.js", () => ({ setAgentStatus, setErrorStatus, setIdleStatus }));

describe("proposeFix", () => {
  beforeEach(() => {
    showWarningMessage.mockClear();
    showErrorMessage.mockClear();
    showInputBox.mockClear();
    withProgress.mockClear();
    getSelectionContext.mockReset();
    buildClient.mockReset();
    proposePatch.mockReset();
    reviewAndApplyPatches.mockClear();
    setAgentStatus.mockClear();
    setErrorStatus.mockClear();
    setIdleStatus.mockClear();
  });

  it("warns and stops when there's no selection", async () => {
    getSelectionContext.mockReturnValue(undefined);
    const { proposeFix } = await import("./propose-fix.js");
    await proposeFix();

    expect(showWarningMessage).toHaveBeenCalled();
    expect(showInputBox).not.toHaveBeenCalled();
  });

  it("stops without generating anything when the task input box is cancelled", async () => {
    getSelectionContext.mockReturnValue({ repoPath: "/repo", context: { path: "a.ts", startLine: 1, endLine: 1, content: "x" } });
    showInputBox.mockResolvedValue(undefined);
    const { proposeFix } = await import("./propose-fix.js");
    await proposeFix();

    expect(buildClient).not.toHaveBeenCalled();
  });

  it("generates a fix scoped to the selection and hands the result to reviewAndApplyPatches", async () => {
    const context = { path: "a.ts", startLine: 1, endLine: 1, content: "x" };
    getSelectionContext.mockReturnValue({ repoPath: "/repo", context });
    showInputBox.mockResolvedValue("fix the bug");
    buildClient.mockResolvedValue({ client: "fake-client", config: "fake-config" });
    proposePatch.mockResolvedValue({ model: "test-model", summary: "summary", results: [] });

    const { proposeFix } = await import("./propose-fix.js");
    await proposeFix();

    expect(proposePatch).toHaveBeenCalledWith("fake-client", "fake-config", "fix the bug", "/repo", [context]);
    expect(reviewAndApplyPatches).toHaveBeenCalledWith("/repo", "fix the bug", "test-model", "summary", []);
    expect(setIdleStatus).toHaveBeenCalled();
  });

  it("shows an error and never reviews when patch generation fails", async () => {
    getSelectionContext.mockReturnValue({ repoPath: "/repo", context: { path: "a.ts", startLine: 1, endLine: 1, content: "x" } });
    showInputBox.mockResolvedValue("fix the bug");
    buildClient.mockResolvedValue({ client: "fake-client", config: "fake-config" });
    proposePatch.mockRejectedValue(new Error("model unreachable"));

    const { proposeFix } = await import("./propose-fix.js");
    await proposeFix();

    expect(setErrorStatus).toHaveBeenCalled();
    expect(showErrorMessage).toHaveBeenCalledWith(expect.stringContaining("model unreachable"));
    expect(reviewAndApplyPatches).not.toHaveBeenCalled();
  });
});
