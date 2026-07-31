import { describe, expect, it } from "vitest";
import { generateTaskPlan } from "../../src/planning/generate-plan.js";
import { PlanGenerationError } from "../../src/planning/errors.js";
import { createFakeChatProvider } from "../helpers/fake-chat-provider.js";

const VALID_PLAN_JSON = JSON.stringify({
  summary: "Add rate limiting.",
  assumptions: [],
  relevantFiles: [],
  steps: [{ id: "1", description: "Add middleware", files: [], verification: ["npm test"] }],
  risks: [],
  requiresApproval: false
});

describe("generateTaskPlan", () => {
  it("returns the parsed plan on the first valid response", async () => {
    const provider = createFakeChatProvider([VALID_PLAN_JSON]);
    const plan = await generateTaskPlan(provider, "model", "system", "user task");
    expect(plan.summary).toBe("Add rate limiting.");
    expect(provider.calls).toHaveLength(1);
  });

  it("recovers when the model wraps the JSON in a markdown fence", async () => {
    const provider = createFakeChatProvider([`\`\`\`json\n${VALID_PLAN_JSON}\n\`\`\``]);
    const plan = await generateTaskPlan(provider, "model", "system", "user task");
    expect(plan.summary).toBe("Add rate limiting.");
  });

  it("retries with a correction message after an invalid response, then succeeds", async () => {
    const provider = createFakeChatProvider(["not json at all", VALID_PLAN_JSON]);
    const plan = await generateTaskPlan(provider, "model", "system", "user task");

    expect(plan.summary).toBe("Add rate limiting.");
    expect(provider.calls).toHaveLength(2);
    // second call includes the first (invalid) response plus a correction request
    const secondCallMessages = provider.calls[1]!;
    expect(secondCallMessages.some((m) => m.role === "assistant" && m.content === "not json at all")).toBe(true);
    expect(secondCallMessages.some((m) => m.role === "user" && /not valid JSON/i.test(m.content))).toBe(true);
  });

  it("throws PlanGenerationError after exhausting all attempts on persistently invalid output", async () => {
    const provider = createFakeChatProvider(["nope", "still nope", "nope again"]);
    await expect(
      generateTaskPlan(provider, "model", "system", "user task", { maxAttempts: 3 })
    ).rejects.toThrow(PlanGenerationError);
    expect(provider.calls).toHaveLength(3);
  });

  it("rejects JSON that is syntactically valid but fails schema validation", async () => {
    const provider = createFakeChatProvider(['{"summary": "ok"}', VALID_PLAN_JSON]);
    const plan = await generateTaskPlan(provider, "model", "system", "user task");
    expect(plan.summary).toBe("Add rate limiting.");
    expect(provider.calls).toHaveLength(2);
  });
});
