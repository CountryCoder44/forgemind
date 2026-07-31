import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { PatchProposalSummary, RepoSummary } from "../../../shared/ipc-types";
import { PatchReviewPanel } from "./PatchReviewPanel";

const REPO: RepoSummary = {
  rootPath: "C:\\Projects\\ChromiTap",
  fileCount: 2,
  directoryCount: 1,
  truncated: false,
  permissionMode: "approved-editing"
};

const PROPOSAL: PatchProposalSummary = {
  contextItems: [],
  repoPath: "C:\\Projects\\ChromiTap",
  model: "test-model",
  summary: "Fix login to validate the session.",
  patches: [
    {
      path: "src/auth.ts",
      status: "valid",
      diff: "--- current\n+++ proposed\n-  return true;\n+  return validateSession(user);",
      originalExcerpt: "return true;",
      replacementExcerpt: "return validateSession(user);",
      explanation: "Actually check the session",
      confidence: "high"
    },
    {
      path: "src/other.ts",
      status: "stale",
      reason: "The expected original content was not found in the current file",
      originalExcerpt: "x",
      replacementExcerpt: "y",
      explanation: "guess",
      confidence: "low"
    }
  ]
};

describe("PatchReviewPanel", () => {
  it("proposes patches, shows valid and rejected patches differently, and applies only checked ones", async () => {
    const api = installFakeFirebackApi({
      proposePatch: vi.fn(async () => PROPOSAL),
      applyPatches: vi.fn(async () => ({
        sessionId: 7,
        worktreePath: "C:\\AppData\\fireback\\worktrees\\w1",
        branchName: "fireback/apply-1",
        appliedPaths: ["src/auth.ts"],
        skippedPaths: [],
        finalDiff: "+  return validateSession(user);",
        discardedEmpty: false
      }))
    });

    render(<PatchReviewPanel repo={REPO} />);
    fireEvent.change(screen.getByPlaceholderText("Describe the change to make..."), { target: { value: "Fix login" } });
    fireEvent.click(screen.getByText("Propose Patches"));

    await waitFor(() => expect(screen.getByText("Fix login to validate the session.")).toBeInTheDocument());
    expect(screen.getByText(/src\/other\.ts — not applicable \(stale\)/)).toBeInTheDocument();
    expect(screen.getByText("The expected original content was not found in the current file")).toBeInTheDocument();

    const applyButton = screen.getByText(/Apply Selected Patch/);
    expect(applyButton).toBeDisabled();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByText("Apply 1 Selected Patch")).not.toBeDisabled();

    fireEvent.click(screen.getByText("Apply 1 Selected Patch"));

    await waitFor(() => expect(screen.getByText(/Applied 1 file\(s\)/)).toBeInTheDocument());
    expect(api.applyPatches).toHaveBeenCalledWith(
      "C:\\Projects\\ChromiTap",
      "Fix login",
      "test-model",
      "Fix login to validate the session.",
      [
        {
          path: "src/auth.ts",
          originalExcerpt: "return true;",
          replacementExcerpt: "return validateSession(user);",
          explanation: "Actually check the session",
          confidence: "high",
          diff: PROPOSAL.patches[0]?.diff
        }
      ]
    );
  });

  it("shows 'nothing was applied' when the apply result reports discardedEmpty", async () => {
    installFakeFirebackApi({
      proposePatch: vi.fn(async () => PROPOSAL),
      applyPatches: vi.fn(async () => ({
        sessionId: -1,
        worktreePath: "",
        branchName: "",
        appliedPaths: [],
        skippedPaths: [{ path: "src/auth.ts", reason: "stale by the time it was applied" }],
        discardedEmpty: true
      }))
    });

    render(<PatchReviewPanel repo={REPO} />);
    fireEvent.change(screen.getByPlaceholderText("Describe the change to make..."), { target: { value: "Fix login" } });
    fireEvent.click(screen.getByText("Propose Patches"));

    await waitFor(() => expect(screen.getAllByRole("checkbox")).toHaveLength(1));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByText("Apply 1 Selected Patch"));

    await waitFor(() =>
      expect(screen.getByText("None of the selected patches were still valid; nothing was applied.")).toBeInTheDocument()
    );
  });
});
