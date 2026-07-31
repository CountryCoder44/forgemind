import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PatchValidationResult } from "@fireback/cli/dist/patching/index.js";

interface FakeButtonEvent {
  item: { result: PatchValidationResult };
}

/**
 * A minimal stand-in for vscode.QuickPick<T> exposing just what review-and-apply.ts uses
 * (items/selectedItems/canSelectMany plus the three event subscriptions) with test-only
 * fire* methods to drive it the way a real user's clicks would.
 */
class FakeQuickPick {
  items: unknown[] = [];
  selectedItems: unknown[] = [];
  canSelectMany = false;
  title = "";
  placeholder = "";
  private acceptHandlers: (() => void)[] = [];
  private hideHandlers: (() => void)[] = [];
  private buttonHandlers: ((e: FakeButtonEvent) => void)[] = [];

  onDidAccept(fn: () => void): void {
    this.acceptHandlers.push(fn);
  }
  onDidHide(fn: () => void): void {
    this.hideHandlers.push(fn);
  }
  onDidTriggerItemButton(fn: (e: FakeButtonEvent) => void): void {
    this.buttonHandlers.push(fn);
  }
  show(): void {}
  hide(): void {
    this.hideHandlers.forEach((fn) => fn());
  }
  dispose(): void {}

  fireAccept(): void {
    this.acceptHandlers.forEach((fn) => fn());
  }
  fireHide(): void {
    this.hideHandlers.forEach((fn) => fn());
  }
  fireButton(item: unknown): void {
    this.buttonHandlers.forEach((fn) => fn({ item: item as { result: PatchValidationResult } }));
  }
}

let lastQuickPick: FakeQuickPick | undefined;
const createQuickPick = vi.fn(() => {
  lastQuickPick = new FakeQuickPick();
  return lastQuickPick;
});
const showWarningMessage = vi.fn();
const showInformationMessage = vi.fn();
const showErrorMessage = vi.fn();
const openDiff = vi.fn();
const applyApprovedPatches = vi.fn();

vi.mock("vscode", () => ({
  window: { createQuickPick, showWarningMessage, showInformationMessage, showErrorMessage },
  ThemeIcon: class {
    constructor(public id: string) {}
  }
}));
vi.mock("./diff-provider.js", () => ({ openDiff }));
vi.mock("./services/apply-service.js", () => ({ applyApprovedPatches }));

function validResult(overrides: Partial<PatchValidationResult["patch"]> = {}): PatchValidationResult {
  return {
    status: "valid",
    diff: "--- diff ---",
    newContent: "new content",
    patch: {
      path: "src/a.ts",
      originalExcerpt: "old",
      replacementExcerpt: "new",
      explanation: "because",
      confidence: "high",
      ...overrides
    }
  };
}

function invalidResult(reason: string): PatchValidationResult {
  return {
    status: "stale",
    reason,
    patch: {
      path: "src/b.ts",
      originalExcerpt: "old",
      replacementExcerpt: "new",
      explanation: "because",
      confidence: "low"
    }
  };
}

describe("reviewAndApplyPatches", () => {
  beforeEach(() => {
    createQuickPick.mockClear();
    showWarningMessage.mockClear();
    showInformationMessage.mockClear();
    showErrorMessage.mockClear();
    openDiff.mockClear();
    applyApprovedPatches.mockClear();
    lastQuickPick = undefined;
  });

  it("warns and never opens a QuickPick when there are no results at all", async () => {
    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    await reviewAndApplyPatches("/repo", "task", "model", "summary", []);

    expect(showWarningMessage).toHaveBeenCalledWith("Fireback didn't propose any changes for this task.");
    expect(createQuickPick).not.toHaveBeenCalled();
  });

  it("warns with rejection reasons when every patch is invalid", async () => {
    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    await reviewAndApplyPatches("/repo", "task", "model", "summary", [invalidResult("stale content")]);

    expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining("stale content"));
    expect(createQuickPick).not.toHaveBeenCalled();
  });

  it("opens the diff view when a QuickPick item's button is triggered", async () => {
    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    const promise = reviewAndApplyPatches("/repo", "task", "model", "summary", [validResult()]);

    lastQuickPick!.fireButton(lastQuickPick!.items[0]);
    expect(openDiff).toHaveBeenCalledWith("src/a.ts", "old", "new");

    lastQuickPick!.fireHide();
    await promise;
  });

  it("applies only the accepted selection and reports success", async () => {
    applyApprovedPatches.mockResolvedValue({
      discardedEmpty: false,
      appliedPaths: ["src/a.ts"],
      skippedPaths: [],
      branchName: "fireback/task",
      worktreePath: "/tmp/worktree",
      sessionId: 1
    });

    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    const promise = reviewAndApplyPatches("/repo", "task", "model", "summary", [validResult()]);

    lastQuickPick!.selectedItems = [lastQuickPick!.items[0]];
    lastQuickPick!.fireAccept();
    await promise;

    expect(applyApprovedPatches).toHaveBeenCalledWith("/repo", "task", "model", "summary", [
      { path: "src/a.ts", originalExcerpt: "old", replacementExcerpt: "new", explanation: "because", confidence: "high", diff: "--- diff ---" }
    ]);
    expect(showInformationMessage).toHaveBeenCalledWith(expect.stringContaining("Applied 1 change"));
  });

  it("applies nothing when the QuickPick is dismissed without accepting", async () => {
    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    const promise = reviewAndApplyPatches("/repo", "task", "model", "summary", [validResult()]);

    lastQuickPick!.fireHide();
    await promise;

    expect(applyApprovedPatches).not.toHaveBeenCalled();
  });

  it("reports discardedEmpty as a warning rather than a success message", async () => {
    applyApprovedPatches.mockResolvedValue({
      discardedEmpty: true,
      appliedPaths: [],
      skippedPaths: [{ path: "src/a.ts", reason: "stale" }],
      branchName: "fireback/task",
      worktreePath: "/tmp/worktree",
      sessionId: -1
    });

    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    const promise = reviewAndApplyPatches("/repo", "task", "model", "summary", [validResult()]);

    lastQuickPick!.selectedItems = [lastQuickPick!.items[0]];
    lastQuickPick!.fireAccept();
    await promise;

    expect(showWarningMessage).toHaveBeenCalledWith(expect.stringContaining("no changes were made"));
    expect(showInformationMessage).not.toHaveBeenCalled();
  });

  it("shows an error message when applying throws", async () => {
    applyApprovedPatches.mockRejectedValue(new Error("git worktree add failed"));

    const { reviewAndApplyPatches } = await import("./review-and-apply.js");
    const promise = reviewAndApplyPatches("/repo", "task", "model", "summary", [validResult()]);

    lastQuickPick!.selectedItems = [lastQuickPick!.items[0]];
    lastQuickPick!.fireAccept();
    await promise;

    expect(showErrorMessage).toHaveBeenCalledWith(expect.stringContaining("git worktree add failed"));
  });
});
