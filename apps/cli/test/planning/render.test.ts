import { describe, expect, it } from "vitest";
import type { AnnotatedTaskPlan } from "../../src/planning/annotate-plan.js";
import { renderPlanAsMarkdown } from "../../src/planning/render-markdown.js";
import { renderPlanForConsole } from "../../src/planning/render-console.js";

const PLAN: AnnotatedTaskPlan = {
  summary: "Add rate limiting to the login endpoint.",
  assumptions: ["Express is the web framework in use."],
  relevantFiles: [
    { path: "src/auth.ts", reason: "contains the login handler", exists: true },
    { path: "src/middleware/rate-limiter.ts", reason: "new middleware", exists: false }
  ],
  steps: [
    {
      id: "step-1",
      description: "Add a rate limiter middleware",
      files: [
        { path: "src/middleware/rate-limiter.ts", exists: false },
        { path: "src/auth.ts", exists: true }
      ],
      verification: ["npm test", "Manually attempt 10 rapid logins and confirm the 6th is rejected"]
    }
  ],
  risks: ["Could lock out legitimate users if limits are too strict"],
  requiresApproval: true
};

describe("renderPlanAsMarkdown", () => {
  const markdown = renderPlanAsMarkdown(PLAN, {
    task: "Add rate limiting to login",
    repoPath: "C:\\Projects\\ChromiTap",
    model: "qwen2.5-coder:7b",
    generatedAt: "2026-07-29T00:00:00.000Z"
  });

  it("includes the task, repo, model, and approval metadata", () => {
    expect(markdown).toContain("**Task**: Add rate limiting to login");
    expect(markdown).toContain("**Repository**: C:\\Projects\\ChromiTap");
    expect(markdown).toContain("**Model**: qwen2.5-coder:7b");
    expect(markdown).toContain("**Requires approval**: Yes");
  });

  it("flags a not-found file as a possible new file", () => {
    expect(markdown).toContain("`src/middleware/rate-limiter.ts` (not found in repository - new file?)");
    expect(markdown).toContain("`src/auth.ts` — contains the login handler");
  });

  it("numbers steps and lists verification items", () => {
    expect(markdown).toContain("### 1. Add a rate limiter middleware (`step-1`)");
    expect(markdown).toContain("- npm test");
  });
});

describe("renderPlanForConsole", () => {
  const text = renderPlanForConsole(PLAN);

  it("includes the summary, steps, and approval line", () => {
    expect(text).toContain("Summary: Add rate limiting to the login endpoint.");
    expect(text).toContain("1. [step-1] Add a rate limiter middleware");
    expect(text).toContain("Requires approval: yes");
  });

  it("marks a non-existent file as new inline", () => {
    expect(text).toContain("src/middleware/rate-limiter.ts (new)");
  });
});
