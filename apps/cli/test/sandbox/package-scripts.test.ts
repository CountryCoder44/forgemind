import { afterEach, describe, expect, it } from "vitest";
import { resolveScriptName } from "../../src/sandbox/package-scripts.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("resolveScriptName", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("finds the exact script name for a kind", async () => {
    repo = await createFixtureRepo({
      "package.json": JSON.stringify({ scripts: { test: "vitest run", lint: "eslint ." } })
    });
    const handle = await openRepository(repo.dir);
    expect(await resolveScriptName(handle, "test")).toBe("test");
    expect(await resolveScriptName(handle, "lint")).toBe("lint");
    expect(await resolveScriptName(handle, "build")).toBeUndefined();
  });

  it("recognizes an alias (type-check) for the typecheck kind", async () => {
    repo = await createFixtureRepo({
      "package.json": JSON.stringify({ scripts: { "type-check": "tsc --noEmit" } })
    });
    const handle = await openRepository(repo.dir);
    expect(await resolveScriptName(handle, "typecheck")).toBe("type-check");
  });

  it("returns undefined when there is no package.json at all", async () => {
    repo = await createFixtureRepo({ "README.md": "hello" });
    const handle = await openRepository(repo.dir);
    expect(await resolveScriptName(handle, "test")).toBeUndefined();
  });

  it("returns undefined for malformed package.json rather than throwing", async () => {
    repo = await createFixtureRepo({ "package.json": "{ not valid json" });
    const handle = await openRepository(repo.dir);
    expect(await resolveScriptName(handle, "test")).toBeUndefined();
  });

  it("returns undefined when package.json has no scripts object", async () => {
    repo = await createFixtureRepo({ "package.json": JSON.stringify({ name: "demo" }) });
    const handle = await openRepository(repo.dir);
    expect(await resolveScriptName(handle, "test")).toBeUndefined();
  });
});
