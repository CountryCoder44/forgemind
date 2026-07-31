import { afterEach, describe, expect, it } from "vitest";
import { annotatePlanFileExistence } from "../../src/planning/annotate-plan.js";
import type { TaskPlan } from "../../src/planning/task-plan-schema.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("annotatePlanFileExistence", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("marks existing files as exists:true and proposed-new files as exists:false", async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login() {}" });
    const handle = await openRepository(repo.dir);

    const plan: TaskPlan = {
      summary: "Add rate limiting",
      assumptions: [],
      relevantFiles: [
        { path: "src/auth.ts", reason: "existing login handler" },
        { path: "src/middleware/rate-limiter.ts", reason: "new middleware to create" }
      ],
      steps: [
        {
          id: "1",
          description: "Create middleware",
          files: ["src/middleware/rate-limiter.ts", "src/auth.ts"],
          verification: ["npm test"]
        }
      ],
      risks: [],
      requiresApproval: false
    };

    const annotated = await annotatePlanFileExistence(handle, plan);

    expect(annotated.relevantFiles.find((f) => f.path === "src/auth.ts")?.exists).toBe(true);
    expect(annotated.relevantFiles.find((f) => f.path === "src/middleware/rate-limiter.ts")?.exists).toBe(false);

    const stepFiles = annotated.steps[0]!.files;
    expect(stepFiles.find((f) => f.path === "src/auth.ts")?.exists).toBe(true);
    expect(stepFiles.find((f) => f.path === "src/middleware/rate-limiter.ts")?.exists).toBe(false);
  });

  it("normalizes leading './' and backslashes before comparing", async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login() {}" });
    const handle = await openRepository(repo.dir);

    const plan: TaskPlan = {
      summary: "s",
      assumptions: [],
      relevantFiles: [{ path: "./src/auth.ts", reason: "r" }],
      steps: [{ id: "1", description: "d", files: ["src\\auth.ts"], verification: [] }],
      risks: [],
      requiresApproval: false
    };

    const annotated = await annotatePlanFileExistence(handle, plan);
    expect(annotated.relevantFiles[0]?.exists).toBe(true);
    expect(annotated.steps[0]!.files[0]?.exists).toBe(true);
  });
});
