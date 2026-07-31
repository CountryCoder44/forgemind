import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { RepoSummary } from "../../../shared/ipc-types";
import { RepositorySelector } from "./RepositorySelector";

describe("RepositorySelector", () => {
  it("shows 'No repository open' when nothing is current", () => {
    installFakeFirebackApi();
    render(<RepositorySelector current={null} onOpened={vi.fn()} />);
    expect(screen.getByText("No repository open")).toBeInTheDocument();
  });

  it("shows the current repository's path", () => {
    installFakeFirebackApi();
    const current: RepoSummary = {
      rootPath: "C:\\Projects\\ChromiTap",
      fileCount: 3,
      directoryCount: 1,
      truncated: false,
      permissionMode: "explain-only"
    };
    render(<RepositorySelector current={current} onOpened={vi.fn()} />);
    expect(screen.getByText("C:\\Projects\\ChromiTap")).toBeInTheDocument();
  });

  it("lists recent repositories excluding the current one, and opens one on click", async () => {
    const api = installFakeFirebackApi({
      listRecentRepositories: vi.fn(async () => [
        { rootPath: "C:\\Projects\\A", lastOpenedAt: "2026-01-01T00:00:00.000Z" },
        { rootPath: "C:\\Projects\\B", lastOpenedAt: "2026-01-02T00:00:00.000Z" }
      ])
    });
    const onOpened = vi.fn();
    const current: RepoSummary = {
      rootPath: "C:\\Projects\\A",
      fileCount: 1,
      directoryCount: 0,
      truncated: false,
      permissionMode: "explain-only"
    };

    render(<RepositorySelector current={current} onOpened={onOpened} />);

    await waitFor(() => expect(screen.getByText("C:\\Projects\\B")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "C:\\Projects\\A" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("C:\\Projects\\B"));

    await waitFor(() => expect(onOpened).toHaveBeenCalledWith(expect.objectContaining({ rootPath: "C:\\Projects\\B" })));
    expect(api.openRepository).toHaveBeenCalledWith("C:\\Projects\\B");
  });

  it("shows an error message when opening a folder fails", async () => {
    installFakeFirebackApi({
      pickAndOpenRepository: vi.fn(async () => {
        throw new Error("Not a Git repository");
      })
    });

    render(<RepositorySelector current={null} onOpened={vi.fn()} />);
    fireEvent.click(screen.getByText("Open folder..."));

    await waitFor(() => expect(screen.getByText("Not a Git repository")).toBeInTheDocument());
  });
});
