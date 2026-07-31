import { afterEach, describe, expect, it } from "vitest";
import type { Patch } from "../../src/patching/patch-schema.js";
import { validatePatch, validatePatchProposal } from "../../src/patching/validate-patch.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

function makePatch(overrides: Partial<Patch> = {}): Patch {
  return {
    path: "src/auth.ts",
    originalExcerpt: "return true;",
    replacementExcerpt: "return validateSession(user);",
    explanation: "Actually validate the session instead of always succeeding",
    confidence: "high",
    ...overrides
  };
}

describe("validatePatch", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("marks a patch valid and produces a unified diff when the excerpt appears exactly once", async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return true;\n}\n" });
    const handle = await openRepository(repo.dir);

    const result = await validatePatch(handle, makePatch());
    expect(result.status).toBe("valid");
    expect(result.newContent).toBe("export function login(user) {\n  return validateSession(user);\n}\n");
    expect(result.diff).toContain("-  return true;");
    expect(result.diff).toContain("+  return validateSession(user);");
  });

  it("marks a patch stale when the original excerpt is no longer present", async () => {
    repo = await createFixtureRepo({ "src/auth.ts": "export function login(user) {\n  return false;\n}\n" });
    const handle = await openRepository(repo.dir);

    const result = await validatePatch(handle, makePatch());
    expect(result.status).toBe("stale");
    expect(result.reason).toMatch(/not found/i);
  });

  it("marks a patch ambiguous when the original excerpt appears more than once", async () => {
    repo = await createFixtureRepo({
      "src/auth.ts": "function a() {\n  return true;\n}\nfunction b() {\n  return true;\n}\n"
    });
    const handle = await openRepository(repo.dir);

    const result = await validatePatch(handle, makePatch());
    expect(result.status).toBe("ambiguous");
    expect(result.reason).toMatch(/2 times/);
  });

  it("marks a patch not-found when the target file doesn't exist", async () => {
    repo = await createFixtureRepo({ "README.md": "hello" });
    const handle = await openRepository(repo.dir);

    const result = await validatePatch(handle, makePatch({ path: "src/does-not-exist.ts" }));
    expect(result.status).toBe("not-found");
  });

  it("marks a patch ignored when the target file is excluded by ignore rules", async () => {
    repo = await createFixtureRepo({ ".env": "API_KEY=secret" });
    const handle = await openRepository(repo.dir);

    const result = await validatePatch(handle, makePatch({ path: ".env", originalExcerpt: "API_KEY=secret" }));
    expect(result.status).toBe("ignored");
  });

  it("supports a pure-deletion patch with an empty replacementExcerpt", async () => {
    repo = await createFixtureRepo({ "src/a.ts": "line1\nline2\nline3\n" });
    const handle = await openRepository(repo.dir);

    const result = await validatePatch(
      handle,
      makePatch({ path: "src/a.ts", originalExcerpt: "line2\n", replacementExcerpt: "" })
    );
    expect(result.status).toBe("valid");
    expect(result.newContent).toBe("line1\nline3\n");
  });
});

describe("validatePatchProposal", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("chains multiple patches to the same file against each earlier valid patch's result", async () => {
    repo = await createFixtureRepo({ "src/a.ts": "const x = 1;\n" });
    const handle = await openRepository(repo.dir);

    const results = await validatePatchProposal(handle, [
      makePatch({ path: "src/a.ts", originalExcerpt: "const x = 1;", replacementExcerpt: "const x = 2;" }),
      makePatch({ path: "src/a.ts", originalExcerpt: "const x = 2;", replacementExcerpt: "const x = 3;" })
    ]);

    expect(results[0]?.status).toBe("valid");
    expect(results[1]?.status).toBe("valid");
    expect(results[1]?.newContent).toBe("const x = 3;\n");
  });

  it("validates independently across different files", async () => {
    repo = await createFixtureRepo({ "a.ts": "const a = 1;\n", "b.ts": "const b = 1;\n" });
    const handle = await openRepository(repo.dir);

    const results = await validatePatchProposal(handle, [
      makePatch({ path: "a.ts", originalExcerpt: "const a = 1;", replacementExcerpt: "const a = 2;" }),
      makePatch({ path: "b.ts", originalExcerpt: "const b = 1;", replacementExcerpt: "const b = 2;" })
    ]);

    expect(results.every((r) => r.status === "valid")).toBe(true);
  });
});
