import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { MemorySummary, RepoSummary } from "../../../shared/ipc-types";
import { MemoryPanel } from "./MemoryPanel";

const REPO: RepoSummary = {
  rootPath: "C:\\Projects\\ChromiTap",
  fileCount: 2,
  directoryCount: 1,
  truncated: false,
  permissionMode: "explain-only"
};

function makeMemory(overrides: Partial<MemorySummary> = {}): MemorySummary {
  return {
    id: 1,
    category: "user-preferences",
    text: "Use TypeScript strict mode.",
    source: "user",
    relatedFiles: [],
    active: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

describe("MemoryPanel", () => {
  it("lists existing memory records", async () => {
    installFakeFirebackApi({ listMemories: vi.fn(async () => [makeMemory()]) });
    render(<MemoryPanel repo={REPO} />);
    await waitFor(() => expect(screen.getByText("Use TypeScript strict mode.")).toBeInTheDocument());
  });

  it("adds a memory directly and refreshes the list", async () => {
    let stored: MemorySummary[] = [];
    const api = installFakeFirebackApi({
      listMemories: vi.fn(async () => stored),
      addMemory: vi.fn(async (_rootPath: string, draft: { category: MemorySummary["category"]; text: string }) => {
        const created = makeMemory({ id: 2, category: draft.category, text: draft.text });
        stored = [created];
        return created;
      })
    });

    render(<MemoryPanel repo={REPO} />);
    await waitFor(() => expect(screen.getByText("No memory records found.")).toBeInTheDocument());

    fireEvent.change(screen.getByPlaceholderText("A fact or rule to remember..."), {
      target: { value: "Never log API keys." }
    });
    fireEvent.click(screen.getByText("Add"));

    await waitFor(() => expect(api.addMemory).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("Never log API keys.")).toBeInTheDocument());
  });

  it("suggests a memory from a note and saves it on approval", async () => {
    let stored: MemorySummary[] = [];
    const api = installFakeFirebackApi({
      listMemories: vi.fn(async () => stored),
      suggestMemory: vi.fn(async () => ({
        category: "security-rules" as const,
        text: "Never log API keys.",
        relatedFiles: [],
        confidence: "high" as const
      })),
      saveSuggestedMemory: vi.fn(async (_rootPath: string, draft: { category: MemorySummary["category"]; text: string }) => {
        const created = makeMemory({ id: 3, category: draft.category, text: draft.text, source: "assistant" });
        stored = [created];
        return created;
      })
    });

    render(<MemoryPanel repo={REPO} />);
    fireEvent.change(screen.getByPlaceholderText("Describe what to remember in your own words..."), {
      target: { value: "never log api keys anywhere" }
    });
    fireEvent.click(screen.getByText("Suggest"));

    await waitFor(() => expect(screen.getByText(/\[security-rules\] Never log API keys\./)).toBeInTheDocument());
    fireEvent.click(screen.getByText("Save this memory"));

    await waitFor(() => expect(api.saveSuggestedMemory).toHaveBeenCalled());
  });

  it("forgets and reactivates a record", async () => {
    let memory = makeMemory();
    const api = installFakeFirebackApi({
      listMemories: vi.fn(async () => [memory]),
      setMemoryActive: vi.fn(async (id: number, active: boolean) => {
        memory = { ...memory, active };
        return memory;
      })
    });

    render(<MemoryPanel repo={REPO} />);
    await waitFor(() => expect(screen.getByText("Forget")).toBeInTheDocument());

    fireEvent.click(screen.getByText("Forget"));
    await waitFor(() => expect(api.setMemoryActive).toHaveBeenCalledWith(1, false));
  });

  it("deletes a record after confirmation", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    let stored = [makeMemory()];
    const api = installFakeFirebackApi({
      listMemories: vi.fn(async () => stored),
      deleteMemory: vi.fn(async () => {
        stored = [];
      })
    });

    render(<MemoryPanel repo={REPO} />);
    await waitFor(() => expect(screen.getByText("Delete")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Delete"));

    await waitFor(() => expect(api.deleteMemory).toHaveBeenCalledWith(1));
    confirmSpy.mockRestore();
  });

  it("previews and confirms an import", async () => {
    const api = installFakeFirebackApi({
      listMemories: vi.fn(async () => []),
      previewMemoryImport: vi.fn(async () => ({
        path: "C:\\import.json",
        format: "json" as const,
        records: [{ category: "user-preferences" as const, text: "Imported fact.", source: "import", relatedFiles: [] }]
      }))
    });

    render(<MemoryPanel repo={REPO} />);
    fireEvent.click(screen.getByText("Import from file..."));

    await waitFor(() => expect(screen.getByText(/Imported fact\./)).toBeInTheDocument());
    fireEvent.click(screen.getByText("Confirm Import"));

    await waitFor(() => expect(api.confirmMemoryImport).toHaveBeenCalledWith(REPO.rootPath, expect.any(Array)));
  });
});
