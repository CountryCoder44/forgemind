import Parser from "tree-sitter";
import JavaScriptLanguage from "tree-sitter-javascript";
import TypeScriptLanguages from "tree-sitter-typescript";

// TS grammar has type_identifier for class/interface/type-alias names; plain JS has no such node type,
// so the two language families need separate query sources even though the shape is otherwise identical.
const SYMBOL_QUERY_TS = `
(function_declaration name: (identifier) @function.name) @function.node
(class_declaration name: (type_identifier) @class.name) @class.node
(interface_declaration name: (type_identifier) @interface.name) @interface.node
(type_alias_declaration name: (type_identifier) @type_alias.name) @type_alias.node
(enum_declaration name: (identifier) @enum.name) @enum.node
(method_definition name: (property_identifier) @method.name) @method.node
(variable_declarator name: (identifier) @variable.name value: [(arrow_function) (function_expression)]) @variable.node
`;

const SYMBOL_QUERY_JS = `
(function_declaration name: (identifier) @function.name) @function.node
(class_declaration name: (identifier) @class.name) @class.node
(method_definition name: (property_identifier) @method.name) @method.node
(variable_declarator name: (identifier) @variable.name value: [(arrow_function) (function_expression)]) @variable.node
`;

const IMPORT_QUERY = `(import_statement source: (string (string_fragment) @source)) @import`;

export type ParseableLanguage = "typescript" | "tsx" | "javascript";

export interface LanguageProfile {
  parser: Parser;
  symbolQuery: Parser.Query;
  importQuery: Parser.Query;
}

const profiles = new Map<ParseableLanguage, LanguageProfile>();

function grammarFor(language: ParseableLanguage): unknown {
  switch (language) {
    case "typescript":
      return TypeScriptLanguages.typescript;
    case "tsx":
      return TypeScriptLanguages.tsx;
    case "javascript":
      return JavaScriptLanguage;
  }
}

function buildProfile(language: ParseableLanguage): LanguageProfile {
  const grammar = grammarFor(language);
  const parser = new Parser();
  parser.setLanguage(grammar);
  const symbolQuerySource = language === "javascript" ? SYMBOL_QUERY_JS : SYMBOL_QUERY_TS;
  return {
    parser,
    symbolQuery: new Parser.Query(grammar, symbolQuerySource),
    importQuery: new Parser.Query(grammar, IMPORT_QUERY)
  };
}

/** Parsers/queries are expensive to construct, so each language's profile is built once and reused. */
export function getLanguageProfile(language: ParseableLanguage): LanguageProfile {
  let profile = profiles.get(language);
  if (!profile) {
    profile = buildProfile(language);
    profiles.set(language, profile);
  }
  return profile;
}
