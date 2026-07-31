import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { RepoSummary } from "../../../shared/ipc-types";
import { SettingsPanel } from "./SettingsPanel";

const REPO: RepoSummary = {
  rootPath: "C:\\Projects\\ChromiTap",
  fileCount: 2,
  directoryCount: 1,
  truncated: false,
  permissionMode: "explain-only"
};

describe("SettingsPanel", () => {
  it("lists installed models and shows the current permission mode's description", async () => {
    installFakeFirebackApi({
      listInstalledModels: vi.fn(async () => [{ name: "qwen2.5-coder:7b" }, { name: "llama3:8b" }])
    });

    render(<SettingsPanel repo={REPO} onRepoUpdated={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("qwen2.5-coder:7b")).toBeInTheDocument());
    expect(screen.getByText("llama3:8b")).toBeInTheDocument();
    expect(screen.getByText(/Cannot change files or run commands/)).toBeInTheDocument();
  });

  it("changes the permission mode and reports the update upward", async () => {
    const onRepoUpdated = vi.fn();
    const api = installFakeFirebackApi({
      setPermissionMode: vi.fn(async (rootPath: string, mode: RepoSummary["permissionMode"]) => ({
        ...REPO,
        rootPath,
        permissionMode: mode
      }))
    });

    render(<SettingsPanel repo={REPO} onRepoUpdated={onRepoUpdated} />);
    fireEvent.change(screen.getByDisplayValue("Explain Only"), { target: { value: "approved-editing" } });

    await waitFor(() => expect(api.setPermissionMode).toHaveBeenCalledWith(REPO.rootPath, "approved-editing"));
    await waitFor(() =>
      expect(onRepoUpdated).toHaveBeenCalledWith(expect.objectContaining({ permissionMode: "approved-editing" }))
    );
  });

  it("changes the model and reports the update upward", async () => {
    const onRepoUpdated = vi.fn();
    const api = installFakeFirebackApi({
      listInstalledModels: vi.fn(async () => [{ name: "qwen2.5-coder:7b" }]),
      setDefaultModel: vi.fn(async (rootPath: string, model: string | null) => ({
        ...REPO,
        rootPath,
        defaultModel: model ?? undefined
      }))
    });

    render(<SettingsPanel repo={REPO} onRepoUpdated={onRepoUpdated} />);
    await waitFor(() => expect(screen.getByText("qwen2.5-coder:7b")).toBeInTheDocument());

    const [, modelSelect] = screen.getAllByRole("combobox");
    fireEvent.change(modelSelect as HTMLSelectElement, { target: { value: "qwen2.5-coder:7b" } });

    await waitFor(() => expect(api.setDefaultModel).toHaveBeenCalledWith(REPO.rootPath, "qwen2.5-coder:7b"));
    expect(onRepoUpdated).toHaveBeenCalledWith(expect.objectContaining({ defaultModel: "qwen2.5-coder:7b" }));
  });
});
