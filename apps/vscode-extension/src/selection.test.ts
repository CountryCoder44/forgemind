import { describe, expect, it, vi } from "vitest";

interface FakePosition {
  line: number;
}

interface FakeSelection {
  isEmpty: boolean;
  start: FakePosition;
  end: FakePosition;
}

interface FakeDocument {
  uri: { fsPath: string };
  lineCount: number;
  getText: (selection?: FakeSelection) => string;
}

const activeTextEditor = vi.fn<() => { document: FakeDocument; selection: FakeSelection } | undefined>();
const getWorkspaceFolder = vi.fn<(uri: unknown) => { uri: { fsPath: string } } | undefined>();

vi.mock("vscode", () => ({
  window: {
    get activeTextEditor() {
      return activeTextEditor();
    }
  },
  workspace: {
    getWorkspaceFolder: (uri: unknown) => getWorkspaceFolder(uri)
  }
}));

function makeDocument(fsPath: string, fullText: string): FakeDocument {
  const lines = fullText.split("\n");
  return {
    uri: { fsPath },
    lineCount: lines.length,
    getText: (selection?: FakeSelection) => {
      if (!selection) return fullText;
      return lines.slice(selection.start.line, selection.end.line + 1).join("\n");
    }
  };
}

describe("getSelectionContext", () => {
  it("returns undefined when there's no active editor", async () => {
    activeTextEditor.mockReturnValue(undefined);
    const { getSelectionContext } = await import("./selection.js");
    expect(getSelectionContext()).toBeUndefined();
  });

  it("returns undefined when the active document isn't inside a workspace folder", async () => {
    activeTextEditor.mockReturnValue({
      document: makeDocument("C:/repo/src/a.ts", "line1\nline2"),
      selection: { isEmpty: true, start: { line: 0 }, end: { line: 0 } }
    });
    getWorkspaceFolder.mockReturnValue(undefined);
    const { getSelectionContext } = await import("./selection.js");
    expect(getSelectionContext()).toBeUndefined();
  });

  it("uses the selection range and content when there's a non-empty selection", async () => {
    activeTextEditor.mockReturnValue({
      document: makeDocument("C:/repo/src/a.ts", "one\ntwo\nthree\nfour"),
      selection: { isEmpty: false, start: { line: 1 }, end: { line: 2 } }
    });
    getWorkspaceFolder.mockReturnValue({ uri: { fsPath: "C:/repo" } });
    const { getSelectionContext } = await import("./selection.js");

    const result = getSelectionContext();
    expect(result?.repoPath).toBe("C:/repo");
    expect(result?.context).toEqual({
      path: "src/a.ts",
      startLine: 2,
      endLine: 3,
      content: "two\nthree"
    });
  });

  it("falls back to the whole document when there's no selection", async () => {
    activeTextEditor.mockReturnValue({
      document: makeDocument("C:/repo/src/a.ts", "one\ntwo"),
      selection: { isEmpty: true, start: { line: 0 }, end: { line: 0 } }
    });
    getWorkspaceFolder.mockReturnValue({ uri: { fsPath: "C:/repo" } });
    const { getSelectionContext } = await import("./selection.js");

    const result = getSelectionContext();
    expect(result?.context).toEqual({
      path: "src/a.ts",
      startLine: 1,
      endLine: 2,
      content: "one\ntwo"
    });
  });
});
