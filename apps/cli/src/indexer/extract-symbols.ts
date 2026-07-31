import type Parser from "tree-sitter";
import { getLanguageProfile, type ParseableLanguage } from "./parsers.js";
import type { ExtractedImport, ExtractedSymbol, ExtractionResult, SymbolKind } from "./types.js";

const KNOWN_KINDS: readonly SymbolKind[] = [
  "function",
  "class",
  "interface",
  "type_alias",
  "enum",
  "method",
  "variable"
];

function isSymbolKind(value: string): value is SymbolKind {
  return (KNOWN_KINDS as readonly string[]).includes(value);
}

/** Slices from the declaration's start up to (not including) its body, so a signature reads like a header. */
function computeSignature(node: Parser.SyntaxNode, source: string): string {
  let boundary = node.childForFieldName("body");
  if (!boundary) {
    const value = node.childForFieldName("value");
    if (value && (value.type === "arrow_function" || value.type === "function_expression")) {
      boundary = value.childForFieldName("body") ?? value;
    } else {
      boundary = value;
    }
  }
  const endIndex = boundary ? boundary.startIndex : node.endIndex;
  return source.slice(node.startIndex, endIndex).replace(/\s+/g, " ").trim();
}

/** A `variable_declarator`'s export wrapper is its grandparent (lexical_declaration -> export_statement). */
function isExported(node: Parser.SyntaxNode): boolean {
  const container = node.type === "variable_declarator" ? node.parent : node;
  return container?.parent?.type === "export_statement";
}

function extractSymbols(rootNode: Parser.SyntaxNode, query: Parser.Query, source: string): ExtractedSymbol[] {
  const symbols: ExtractedSymbol[] = [];
  for (const match of query.matches(rootNode)) {
    const nodeCapture = match.captures.find((c) => c.name.endsWith(".node"));
    const nameCapture = match.captures.find((c) => c.name.endsWith(".name"));
    if (!nodeCapture || !nameCapture) continue;

    const kind = nodeCapture.name.split(".")[0];
    if (!kind || !isSymbolKind(kind)) continue;

    symbols.push({
      name: nameCapture.node.text,
      kind,
      startLine: nodeCapture.node.startPosition.row + 1,
      endLine: nodeCapture.node.endPosition.row + 1,
      signature: computeSignature(nodeCapture.node, source),
      exported: isExported(nodeCapture.node)
    });
  }
  return symbols;
}

function extractImports(rootNode: Parser.SyntaxNode, query: Parser.Query): ExtractedImport[] {
  const imports: ExtractedImport[] = [];
  for (const match of query.matches(rootNode)) {
    const sourceCapture = match.captures.find((c) => c.name === "source");
    if (!sourceCapture) continue;
    const specifier = sourceCapture.node.text;
    imports.push({
      specifier,
      isRelative: specifier.startsWith("."),
      lineNumber: sourceCapture.node.startPosition.row + 1
    });
  }
  return imports;
}

export function extractFromSource(language: ParseableLanguage, source: string): ExtractionResult {
  const profile = getLanguageProfile(language);
  const tree = profile.parser.parse(source);
  return {
    symbols: extractSymbols(tree.rootNode, profile.symbolQuery, source),
    imports: extractImports(tree.rootNode, profile.importQuery)
  };
}
