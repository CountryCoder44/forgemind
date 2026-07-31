import { beforeEach, describe, expect, it, vi } from "vitest";

const showWarningMessage = vi.fn();
const showErrorMessage = vi.fn();
const showInputBox = vi.fn();
const withProgress = vi.fn((_opts: unknown, task: () => unknown) => task());
const workspaceFolders: { uri: { fsPath: string } }[] = [];
const buildClient = vi.fn();
const proposePatch = vi.fn();
const reviewAndApplyPatches = vi.fn();
const setAgentStatus = vi.fn();
const setErrorStatus = vi.fn();
const setIdleStatus = vi.fn();

vi.mock("vscode", () => ({
  window: { showWarningMessage, showErrorMessage, showInputBox, withProgress },
  workspace: {
    get workspaceFolders() {
      return workspaceFolders;
    }
  },
  ProgressLocation: { Notification: 15 }
}));
vi.mock("../services/client.js", () => ({ buildClient }));
vi.mock("../services/patch-service.js", () => ({ proposePatch }));
vi.mock("../review-and-apply.js", () => ({ reviewAndApplyPatches }));
vi.mock("../status-bar.js", () => ({ setAgentStatus, setErrorStatus, setIdleStatus }));

describe("sendTaskToAgent", () => {
  beforeEach(() => {
    showWarningMessage.mockClear();
    showErrorMessage.mockClear();
    showInputBox.mockClear();
    withProgress.mockClear();
    workspaceFolders.length = 0;
    buildClient.mockReset();
    proposePatch.mockReset();
    reviewAndApplyPatches.mockClear();
    setAgentStatus.mockClear();
    setErrorStatus.mockClear();
    setIdleStatus.mockClear();
  });

  it("warns and stops when no workspace folder is open", async () => {
    const { sendTaskToAgent } = await import("./send-to-agent.js");
    await sendTaskToAgent();

    expect(showWarningMessage).toHaveBeenCalled();
    expect(showInputBox).not.toHaveBeenCalled();
  });

  it("stops without generating anything when the task input box is cancelled", async () => {
    workspaceFolders.push({ uri: { fsPath: "/repo" } });
    showInputBox.mockResolvedValue(undefined);

    const { sendTaskToAgent } = await import("./send-to-agent.js");
    await sendTaskToAgent();

    expect(buildClient).not.toHaveBeenCalled();
  });

  it("runs the task against the whole repo with no focusContext, then reviews the result", async () => {
    workspaceFolders.push({ uri: { fsPath: "/repo" } });
    showInputBox.mockResolvedValue("add input validation");
    buildClient.mockResolvedValue({ client: "fake-client", config: "fake-config" });
    proposePatch.mockResolvedValue({ model: "test-model", summary: "summary", results: [] });

    const { sendTaskToAgent } = await import("./send-to-agent.js");
    await sendTaskToAgent();

    expect(proposePatch).toHaveBeenCalledWith("fake-client", "fake-config", "add input validation", "/repo");
    expect(reviewAndApplyPatches).toHaveBeenCalledWith("/repo", "add input validation", "test-model", "summary", []);
  });

  it("shows an error and never reviews when the task fails", async () => {
    workspaceFolders.push({ uri: { fsPath: "/repo" } });
    showInputBox.mockResolvedValue("add input validation");
    buildClient.mockResolvedValue({ client: "fake-client", config: "fake-config" });
    proposePatch.mockRejectedValue(new Error("model unreachable"));

    const { sendTaskToAgent } = await import("./send-to-agent.js");
    await sendTaskToAgent();

    expect(setErrorStatus).toHaveBeenCalled();
    expect(showErrorMessage).toHaveBeenCalledWith(expect.stringContaining("model unreachable"));
    expect(reviewAndApplyPatches).not.toHaveBeenCalled();
  });
});
