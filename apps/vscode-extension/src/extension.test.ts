import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * extension.ts's only VS Code dependency is the "vscode" module itself (commands.registerCommand,
 * window.createStatusBarItem, workspace.registerTextDocumentContentProvider) - mocked here the same
 * way desktop's ipc.test.ts mocks "electron", so activate()'s actual wiring (which command id maps
 * to which handler) is exercised for real without a running extension host.
 */
const registeredCommands = new Map<string, () => void>();
const subscriptions: unknown[] = [];
const revealMock = vi.fn();

vi.mock("vscode", () => ({
  commands: {
    registerCommand: (id: string, fn: () => void) => {
      registeredCommands.set(id, fn);
      return { dispose: vi.fn() };
    }
  },
  window: {
    createStatusBarItem: () => ({
      show: vi.fn(),
      text: "",
      command: undefined
    })
  },
  workspace: {
    registerTextDocumentContentProvider: () => ({ dispose: vi.fn() })
  },
  StatusBarAlignment: { Left: 1 },
  ThemeIcon: class {
    constructor(public id: string) {}
  }
}));

vi.mock("./chat-panel.js", () => ({
  ChatPanel: { reveal: revealMock }
}));
vi.mock("./commands/explain-code.js", () => ({ explainCode: vi.fn() }));
vi.mock("./commands/propose-fix.js", () => ({ proposeFix: vi.fn() }));
vi.mock("./commands/generate-tests.js", () => ({ generateTests: vi.fn() }));
vi.mock("./commands/send-to-agent.js", () => ({ sendTaskToAgent: vi.fn() }));

describe("activate", () => {
  beforeEach(() => {
    registeredCommands.clear();
    subscriptions.length = 0;
    revealMock.mockClear();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("registers a handler for every contributed command", async () => {
    const { activate } = await import("./extension.js");
    activate({ subscriptions } as never);

    expect([...registeredCommands.keys()].sort()).toEqual(
      [
        "fireback.openChat",
        "fireback.explainCode",
        "fireback.proposeFix",
        "fireback.generateTests",
        "fireback.sendTaskToAgent"
      ].sort()
    );
  });

  it("fireback.openChat reveals the chat panel", async () => {
    const { activate } = await import("./extension.js");
    activate({ subscriptions } as never);

    registeredCommands.get("fireback.openChat")?.();
    expect(revealMock).toHaveBeenCalledTimes(1);
  });
});
