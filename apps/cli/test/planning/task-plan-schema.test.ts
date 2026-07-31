import { describe, expect, it } from "vitest";
import { TASK_PLAN_JSON_SCHEMA, TaskPlanSchema } from "../../src/planning/task-plan-schema.js";

const VALID_PLAN = {
  summary: "Add rate limiting to the login endpoint.",
  assumptions: ["Express is the web framework in use."],
  relevantFiles: [{ path: "src/auth.ts", reason: "contains the login handler" }],
  steps: [
    {
      id: "step-1",
      description: "Add a rate limiter middleware",
      files: ["src/auth.ts"],
      verification: ["npm test"]
    }
  ],
  risks: ["Could lock out legitimate users if limits are too strict"],
  requiresApproval: true
};

describe("TaskPlanSchema", () => {
  it("accepts a well-formed plan", () => {
    expect(TaskPlanSchema.parse(VALID_PLAN)).toEqual(VALID_PLAN);
  });

  it("rejects a plan with no steps", () => {
    expect(() => TaskPlanSchema.parse({ ...VALID_PLAN, steps: [] })).toThrow();
  });

  it("rejects a plan missing a required field", () => {
    const { summary: _summary, ...withoutSummary } = VALID_PLAN;
    expect(() => TaskPlanSchema.parse(withoutSummary)).toThrow();
  });

  it("rejects a plan with the wrong type for requiresApproval", () => {
    expect(() => TaskPlanSchema.parse({ ...VALID_PLAN, requiresApproval: "yes" })).toThrow();
  });
});

describe("TASK_PLAN_JSON_SCHEMA", () => {
  it("is a flat (non-$ref) JSON Schema object describing the same shape", () => {
    expect(TASK_PLAN_JSON_SCHEMA.type).toBe("object");
    expect(TASK_PLAN_JSON_SCHEMA.$ref).toBeUndefined();
    const properties = TASK_PLAN_JSON_SCHEMA.properties as Record<string, unknown>;
    expect(Object.keys(properties)).toEqual([
      "summary",
      "assumptions",
      "relevantFiles",
      "steps",
      "risks",
      "requiresApproval"
    ]);
  });
});
