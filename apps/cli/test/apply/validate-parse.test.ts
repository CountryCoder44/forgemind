import { describe, expect, it } from "vitest";
import { checkParses } from "../../src/apply/validate-parse.js";

describe("checkParses", () => {
  it("reports no errors for well-formed TypeScript", () => {
    const result = checkParses("src/a.ts", "export function foo(a: number): number {\n  return a + 1;\n}\n");
    expect(result.checked).toBe(true);
    expect(result.hasErrors).toBe(false);
  });

  it("reports errors for syntactically broken TypeScript", () => {
    const result = checkParses("src/a.ts", "export function foo( {\n  return\n");
    expect(result.checked).toBe(true);
    expect(result.hasErrors).toBe(true);
  });

  it("does not attempt to check unsupported/non-code files", () => {
    const result = checkParses("README.md", "# not code, and not even valid TS if it were parsed");
    expect(result.checked).toBe(false);
    expect(result.hasErrors).toBe(false);
  });
});
