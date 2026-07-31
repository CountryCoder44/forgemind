import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installFakeFirebackApi } from "../../../../test/helpers/fake-fireback-api";
import type { RepoSummary } from "../../../shared/ipc-types";
import { PlanPanel } from "./PlanPanel";

const REPO: RepoSummary = {
  rootPath: "C:\\Projects\\ChromiTap",
  fileCount: 2,
  directoryCount: 1,
  truncated: false,
  permissionMode: "plan-only"
};

describe("PlanPanel", () => {
  it("submits the task and renders the returned plan", async () => {
    installFakeFirebackApi({
      generatePlan: vi.fn(async (task: string) => ({
        contextItems: [],
        model: "test-model",
        summary: `Plan for: ${task}`,
        assumptions: ["Redis is available"],
        relevantFiles: [{ path: "src/auth.ts", reason: "login handler", exists: true }],
        steps: [{ id: "1", description: "Add limiter", files: [{ path: "src/auth.ts", exists: true }], verification: ["run the login test"] }],
        risks: ["Could lock out real users"],
        requiresApproval: true,
        savedPath: "C:\\AppData\\fireback\\plans\\plan-1.md"
      }))
    });

    render(<PlanPanel repo={REPO} />);
    fireEvent.change(screen.getByPlaceholderText("Describe a task to plan..."), {
      target: { value: "Add rate limiting" }
    });
    fireEvent.click(screen.getByText("Generate Plan"));

    await waitFor(() => expect(screen.getByText("Plan for: Add rate limiting")).toBeInTheDocument());
    expect(screen.getByText("Requires close review")).toBeInTheDocument();
    expect(screen.getAllByText(/src\/auth\.ts/).length).toBeGreaterThan(0);
    expect(screen.getByText("Could lock out real users")).toBeInTheDocument();
    expect(screen.getByText(/Saved to:/)).toBeInTheDocument();
  });

  it("shows an error message when plan generation fails", async () => {
    installFakeFirebackApi({
      generatePlan: vi.fn(async () => {
        throw new Error("No models are installed");
      })
    });

    render(<PlanPanel repo={REPO} />);
    fireEvent.change(screen.getByPlaceholderText("Describe a task to plan..."), { target: { value: "Do something" } });
    fireEvent.click(screen.getByText("Generate Plan"));

    await waitFor(() => expect(screen.getByText("No models are installed")).toBeInTheDocument());
  });
});
