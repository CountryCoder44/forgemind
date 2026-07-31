import { beforeEach, describe, expect, it, vi } from "vitest";

const showWarningMessage = vi.fn();
const showErrorMessage = vi.fn();
const withProgress = vi.fn((_opts: unknown, task: () => unknown) => task());
const getSelectionContext = vi.fn();
const buildClient = vi.fn();
const proposePatch = vi.fn();
const reviewAndApplyPatches = vi.fn();
const setAgentStatus = vi.fn();
const setErrorStatus = vi.fn();
const setIdleStatus = vi.fn();

vi.mock("vscode", () => ({
  window: { showWarningMessage, showErrorMessage, withProgress },
  ProgressLocation: { Notification: 15 }
}));
vi.mock("../services/client.js", () => ({ buildClient }));
vi.mock("../services/patch-service.js", () => ({ proposePatch }));
vi.mock("../review-and-apply.js", () => ({ reviewAndApplyPatches }));
vi.mock("../selection.js", () => ({ getSelectionContext }));
vi.mock("../status-bar.js", () => ({ setAgentStatus, setErrorStatus, setIdleStatus }));

describe("generateTests", () => {
  beforeEach(() => {
    showWarningMessage.mockClear();
    showErrorMessage.mockClear();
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
    const { generateTests } = await import("./generate-tests.js");
    await generateTests();

    expect(showWarningMessage).toHaveBeenCalled();
    expect(buildClient).not.toHaveBeenCalled();
  });

  it("uses a pre-filled task mentioning the selected file, without prompting the user", async () => {
    const context = { path: "src/a.ts", startLine: 3, endLine: 5, content: "code" };
    getSelectionContext.mockReturnValue({ repoPath: "/repo", context });
    buildClient.mockResolvedValue({ client: "fake-client", config: "fake-config" });
    proposePatch.mockResolvedValue({ model: "test-model", summary: "summary", results: [] });

    const { generateTests } = await import("./generate-tests.js");
    await generateTests();

    expect(proposePatch).toHaveBeenCalledTimes(1);
    const [client, config, task, repoPath, focusContext] = proposePatch.mock.calls[0]!;
    expect(client).toBe("fake-client");
    expect(config).toBe("fake-config");
    expect(task).toContain("src/a.ts");
    expect(repoPath).toBe("/repo");
    expect(focusContext).toEqual([context]);
    expect(reviewAndApplyPatches).toHaveBeenCalledWith("/repo", task, "test-model", "summary", []);
  });

  it("shows an error and never reviews when generation fails", async () => {
    getSelectionContext.mockReturnValue({ repoPath: "/repo", context: { path: "a.ts", startLine: 1, endLine: 1, content: "x" } });
    buildClient.mockResolvedValue({ client: "fake-client", config: "fake-config" });
    proposePatch.mockRejectedValue(new Error("model unreachable"));

    const { generateTests } = await import("./generate-tests.js");
    await generateTests();

    expect(setErrorStatus).toHaveBeenCalled();
    expect(showErrorMessage).toHaveBeenCalledWith(expect.stringContaining("model unreachable"));
    expect(reviewAndApplyPatches).not.toHaveBeenCalled();
  });
});
