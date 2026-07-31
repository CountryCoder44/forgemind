import { describe, expect, it } from "vitest";
import { extractFromSource } from "../../src/indexer/extract-symbols.js";

describe("extractFromSource: typescript", () => {
  const source = [
    "export function foo(a: number): number { return a; }",
    "function notExported() {}",
    "export class Bar { method(x: string): void {} }",
    "export interface Baz { x: number }",
    "export type Qux = { x: number };",
    "export enum Color { Red, Green }",
    "export const handler = (req: unknown, res: unknown) => { return 1; };",
    "import { A, B } from './utils';",
    "import React from 'react';",
    "import * as fs from 'node:fs';"
  ].join("\n");

  const result = extractFromSource("typescript", source);

  it("extracts a function declaration as exported", () => {
    const fn = result.symbols.find((s) => s.name === "foo");
    expect(fn).toMatchObject({ kind: "function", exported: true, startLine: 1, endLine: 1 });
    expect(fn?.signature).toBe("function foo(a: number): number");
  });

  it("extracts a non-exported function as exported: false", () => {
    const fn = result.symbols.find((s) => s.name === "notExported");
    expect(fn).toMatchObject({ kind: "function", exported: false });
  });

  it("extracts a class and its method", () => {
    const cls = result.symbols.find((s) => s.name === "Bar");
    expect(cls).toMatchObject({ kind: "class", exported: true });
    const method = result.symbols.find((s) => s.name === "method");
    expect(method).toMatchObject({ kind: "method", exported: false });
  });

  it("extracts an interface, type alias, and enum", () => {
    expect(result.symbols.find((s) => s.name === "Baz")).toMatchObject({ kind: "interface", exported: true });
    expect(result.symbols.find((s) => s.name === "Qux")).toMatchObject({ kind: "type_alias", exported: true });
    expect(result.symbols.find((s) => s.name === "Color")).toMatchObject({ kind: "enum", exported: true });
  });

  it("extracts an exported const arrow function as a variable symbol, correctly marked exported", () => {
    const handler = result.symbols.find((s) => s.name === "handler");
    expect(handler).toMatchObject({ kind: "variable", exported: true });
    expect(handler?.signature).toBe("handler = (req: unknown, res: unknown) =>");
  });

  it("extracts import specifiers with line numbers and relative/package distinction", () => {
    expect(result.imports).toEqual([
      { specifier: "./utils", isRelative: true, lineNumber: 8 },
      { specifier: "react", isRelative: false, lineNumber: 9 },
      { specifier: "node:fs", isRelative: false, lineNumber: 10 }
    ]);
  });
});

describe("extractFromSource: javascript", () => {
  it("extracts functions and classes using plain identifiers (no type_identifier in JS grammar)", () => {
    const source = ["export function foo(a) { return a; }", "export class Bar { method(x) {} }"].join("\n");
    const result = extractFromSource("javascript", source);
    expect(result.symbols.find((s) => s.name === "foo")).toMatchObject({ kind: "function", exported: true });
    expect(result.symbols.find((s) => s.name === "Bar")).toMatchObject({ kind: "class", exported: true });
  });

  it("does not attempt interface/type_alias/enum extraction (not valid JS)", () => {
    const result = extractFromSource("javascript", "export const x = () => 1;\n");
    expect(result.symbols).toEqual([
      expect.objectContaining({ name: "x", kind: "variable", exported: true })
    ]);
  });
});

describe("extractFromSource: tsx", () => {
  it("parses TSX using the typescript-style queries", () => {
    const source = "export function Component() { return null; }\n";
    const result = extractFromSource("tsx", source);
    expect(result.symbols.find((s) => s.name === "Component")).toMatchObject({ kind: "function", exported: true });
  });
});
