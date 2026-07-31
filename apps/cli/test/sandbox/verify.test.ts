import { afterEach, describe, expect, it } from "vitest";
import { NoScriptConfiguredError } from "../../src/sandbox/errors.js";
import { runVerificationCommand } from "../../src/sandbox/verify.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

// Scripts use `node -e` bodies (no real toolchain, no node_modules) so these tests exercise the
// real npm resolution + spawn pipeline quickly and deterministically.
describe("runVerificationCommand", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("resolves and runs the configured npm script, returning a structured passing result", async () => {
    repo = await createFixtureRepo({
      "package.json": JSON.stringify({
        scripts: { test: "node -e \"console.log('3 passed'); process.exit(0)\"" }
      })
    });
    const handle = await openRepository(repo.dir);

    const result = await runVerificationCommand(handle, "test");
    expect(result.command).toBe("npm run test");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("3 passed");
  });

  it("returns a structured failing result (non-zero exit code) without throwing", async () => {
    repo = await createFixtureRepo({
      "package.json": JSON.stringify({
        scripts: { lint: "node -e \"console.error('1 problem'); process.exit(1)\"" }
      })
    });
    const handle = await openRepository(repo.dir);

    const result = await runVerificationCommand(handle, "lint");
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("1 problem");
  });

  it("throws NoScriptConfiguredError when the repo has no matching script", async () => {
    repo = await createFixtureRepo({ "package.json": JSON.stringify({ scripts: {} }) });
    const handle = await openRepository(repo.dir);

    await expect(runVerificationCommand(handle, "build")).rejects.toThrow(NoScriptConfiguredError);
  });
});
