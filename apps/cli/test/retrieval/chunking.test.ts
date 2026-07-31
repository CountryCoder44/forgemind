import { describe, expect, it } from "vitest";
import { computeChunks } from "../../src/retrieval/chunking.js";

describe("computeChunks", () => {
  it("returns no chunks for empty content", () => {
    expect(computeChunks("", [])).toEqual([]);
    expect(computeChunks("   \n  ", [])).toEqual([]);
  });

  it("chunks a small file as a single whole_file chunk plus its top-level symbols", () => {
    const content = "export function login(user) {\n  return user;\n}\n";
    const symbols = [{ name: "login", kind: "function", startLine: 1, endLine: 3 }];
    const chunks = computeChunks(content, symbols);

    expect(chunks).toContainEqual(
      expect.objectContaining({ kind: "symbol", label: "function login", startLine: 1, endLine: 3 })
    );
    expect(chunks).toContainEqual(expect.objectContaining({ kind: "whole_file", startLine: 1 }));
  });

  it("excludes methods from top-level chunking (they're covered by their class's chunk)", () => {
    const content = ["class Foo {", "  bar() {", "    return 1;", "  }", "}"].join("\n");
    const symbols = [
      { name: "Foo", kind: "class", startLine: 1, endLine: 5 },
      { name: "bar", kind: "method", startLine: 2, endLine: 4 }
    ];
    const chunks = computeChunks(content, symbols);
    expect(chunks.some((c) => c.label === "method bar")).toBe(false);
    expect(chunks.some((c) => c.label === "class Foo")).toBe(true);
  });

  it("falls back to fixed-size overlapping windows for large files with no top-level symbols", () => {
    // Padded so total content exceeds the whole-file inline threshold and actually exercises windowing.
    const lines = Array.from({ length: 200 }, (_, i) => `line ${i}`.padEnd(25, "-"));
    const content = lines.join("\n");
    expect(content.length).toBeGreaterThan(4000);
    const chunks = computeChunks(content, []);

    expect(chunks.every((c) => c.kind === "window")).toBe(true);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]?.startLine).toBe(1);
    expect(chunks[chunks.length - 1]?.endLine).toBe(200);
    // consecutive windows overlap
    expect(chunks[1]!.startLine).toBeLessThan(chunks[0]!.endLine);
  });

  it("does not add a whole_file chunk for large files (only per-symbol chunks)", () => {
    const bigBody = "x".repeat(5000);
    const content = `export function big() {\n${bigBody}\n}\n`;
    const symbols = [{ name: "big", kind: "function", startLine: 1, endLine: 3 }];
    const chunks = computeChunks(content, symbols);
    expect(chunks.some((c) => c.kind === "whole_file")).toBe(false);
    expect(chunks.some((c) => c.kind === "symbol")).toBe(true);
  });
});
