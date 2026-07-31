import { describe, expect, it } from "vitest";
import { resolveNpmRunInvocation } from "../../src/sandbox/npm-invocation.js";

describe("resolveNpmRunInvocation", () => {
  it.skipIf(process.platform !== "win32")(
    "on Windows, runs npm's bundled npm-cli.js through the current node executable (never a bare .cmd)",
    () => {
      const { executable, args } = resolveNpmRunInvocation("lint");
      expect(executable).toBe(process.execPath);
      expect(args[0]).toMatch(/npm-cli\.js$/);
      expect(args.slice(1)).toEqual(["run", "lint"]);
    }
  );

  it.skipIf(process.platform === "win32")("on POSIX, runs npm directly", () => {
    const { executable, args } = resolveNpmRunInvocation("lint");
    expect(executable).toBe("npm");
    expect(args).toEqual(["run", "lint"]);
  });
});
