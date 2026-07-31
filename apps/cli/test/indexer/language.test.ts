import { describe, expect, it } from "vitest";
import { detectLanguage, isParseableLanguage } from "../../src/indexer/language.js";

describe("detectLanguage", () => {
  it.each([
    ["src/index.ts", "typescript"],
    ["src/index.mts", "typescript"],
    ["src/index.cts", "typescript"],
    ["src/App.tsx", "tsx"],
    ["src/index.js", "javascript"],
    ["src/index.mjs", "javascript"],
    ["src/index.cjs", "javascript"],
    ["src/App.jsx", "javascript"],
    ["README.md", "other"],
    ["package.json", "other"],
    ["no-extension", "other"]
  ] as const)("maps %s to %s", (relativePath, expected) => {
    expect(detectLanguage(relativePath)).toBe(expected);
  });
});

describe("isParseableLanguage", () => {
  it("is true for typescript/tsx/javascript and false for other", () => {
    expect(isParseableLanguage("typescript")).toBe(true);
    expect(isParseableLanguage("tsx")).toBe(true);
    expect(isParseableLanguage("javascript")).toBe(true);
    expect(isParseableLanguage("other")).toBe(false);
  });
});
