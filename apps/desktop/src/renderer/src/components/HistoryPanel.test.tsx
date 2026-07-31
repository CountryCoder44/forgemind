import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { AuditEntrySummary } from "../../../shared/ipc-types";
import { HistoryPanel } from "./HistoryPanel";

describe("HistoryPanel", () => {
  it("shows the most recent entry first", async () => {
    const entries: AuditEntrySummary[] = [
      {
        type: "model-interaction",
        timestamp: "2026-01-01T00:00:00.000Z",
        repoPath: "C:\\Projects\\ChromiTap",
        request: "Where is login handled?",
        model: "qwen2.5-coder:7b",
        contextFiles: [],
        responseChars: 42,
        durationMs: 500
      },
      {
        type: "command-execution",
        timestamp: "2026-01-02T00:00:00.000Z",
        repoPath: "C:\\Projects\\ChromiTap",
        command: "npm run test",
        exitCode: 0,
        timedOut: false,
        truncated: false,
        durationMs: 1200
      }
    ];
    installFakeFirebackApi({ listAuditEntries: vi.fn(async () => entries) });

    render(<HistoryPanel />);

    await waitFor(() => expect(screen.getByText(/npm run test/)).toBeInTheDocument());
    const items = screen.getAllByRole("listitem");
    expect(items[0]?.textContent).toContain("npm run test");
    expect(items[1]?.textContent).toContain("Where is login handled?");
  });

  it("shows an empty state and disables Clear log when there's no history", async () => {
    installFakeFirebackApi({ listAuditEntries: vi.fn(async () => []) });
    render(<HistoryPanel />);

    await waitFor(() => expect(screen.getByText("No activity recorded yet.")).toBeInTheDocument());
    expect(screen.getByText("Clear log")).toBeDisabled();
  });

  it("clears the log after confirmation", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    const api = installFakeFirebackApi({
      listAuditEntries: vi.fn(
        async (): Promise<AuditEntrySummary[]> => [
          {
            type: "command-execution",
            timestamp: "2026-01-01T00:00:00.000Z",
            repoPath: "C:\\Projects\\ChromiTap",
            command: "npm run lint",
            exitCode: 1,
            timedOut: false,
            truncated: false,
            durationMs: 300
          }
        ]
      )
    });

    render(<HistoryPanel />);
    await waitFor(() => expect(screen.getByText("Clear log")).not.toBeDisabled());

    fireEvent.click(screen.getByText("Clear log"));

    await waitFor(() => expect(api.clearAudit).toHaveBeenCalled());
    confirmSpy.mockRestore();
  });
});
