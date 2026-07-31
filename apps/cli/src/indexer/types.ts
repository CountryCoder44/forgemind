export type SymbolKind = "function" | "class" | "interface" | "type_alias" | "enum" | "method" | "variable";

export interface ExtractedSymbol {
  name: string;
  kind: SymbolKind;
  startLine: number;
  endLine: number;
  signature: string;
  exported: boolean;
}

export interface ExtractedImport {
  specifier: string;
  isRelative: boolean;
  lineNumber: number;
}

export interface ExtractionResult {
  symbols: ExtractedSymbol[];
  imports: ExtractedImport[];
}
