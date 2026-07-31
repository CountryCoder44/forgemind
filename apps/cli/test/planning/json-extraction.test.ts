import { describe, expect, it } from "vitest";
import { extractJsonObject } from "../../src/planning/json-extraction.js";

describe("extractJsonObject", () => {
  it("returns already-clean JSON unchanged", () => {
    expect(extractJsonObject('{"a":1}')).toBe('{"a":1}');
  });

  it("strips a ```json fenced block", () => {
    expect(extractJsonObject('```json\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it("strips a plain ``` fenced block", () => {
    expect(extractJsonObject('```\n{"a":1}\n```')).toBe('{"a":1}');
  });

  it("extracts a JSON object from surrounding preamble/commentary", () => {
    expect(extractJsonObject('Sure, here is the plan:\n{"a":1}\nLet me know if you need changes.')).toBe('{"a":1}');
  });
});
