import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { RepoSummary, VerificationOutcome } from "../../../shared/ipc-types";
import { VerificationPanel } from "./VerificationPanel";

const REPO: RepoSummary = {
  rootPath: "C:\\Projects\\ChromiTap",
  fileCount: 2,
  directoryCount: 1,
  truncated: false,
  permissionMode: "suggest-changes"
};

describe("VerificationPanel", () => {
  it("runs a check and shows a PASSED result with stdout", async () => {
    installFakeFirebackApi({
      runVerification: vi.fn(
        async (): Promise<VerificationOutcome> => ({
          ranAt: true,
          command: "npm run test",
          exitCode: 0,
          timedOut: false,
          stdout: "3 tests passed",
          stderr: "",
          truncatedStdout: false,
          truncatedStderr: false,
          durationMs: 120
        })
      )
    });

    render(<VerificationPanel repo={REPO} />);
    fireEvent.click(screen.getByText("Run test"));

    await waitFor(() => expect(screen.getByText(/PASSED/)).toBeInTheDocument());
    expect(screen.getByText("3 tests passed")).toBeInTheDocument();
  });

  it("shows a FAILED result with stderr", async () => {
    installFakeFirebackApi({
      runVerification: vi.fn(
        async (): Promise<VerificationOutcome> => ({
          ranAt: true,
          command: "npm run lint",
          exitCode: 1,
          timedOut: false,
          stdout: "",
          stderr: "1 problem found",
          truncatedStdout: false,
          truncatedStderr: false,
          durationMs: 80
        })
      )
    });

    render(<VerificationPanel repo={REPO} />);
    fireEvent.click(screen.getByText("Run lint"));

    await waitFor(() => expect(screen.getByText(/FAILED/)).toBeInTheDocument());
    expect(screen.getByText("1 problem found")).toBeInTheDocument();
  });

  it("shows the not-configured reason when no matching script exists", async () => {
    installFakeFirebackApi({
      runVerification: vi.fn(async (): Promise<VerificationOutcome> => ({ ranAt: false, reason: "No build script is configured." }))
    });

    render(<VerificationPanel repo={REPO} />);
    fireEvent.click(screen.getByText("Run build"));

    await waitFor(() => expect(screen.getByText("No build script is configured.")).toBeInTheDocument());
  });
});
