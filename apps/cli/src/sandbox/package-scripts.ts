import { readRepositoryFile } from "../repository/read-file.js";
import type { RepositoryHandle } from "../repository/types.js";

export type VerificationKind = "typecheck" | "lint" | "build" | "test";

const SCRIPT_ALIASES: Record<VerificationKind, string[]> = {
  typecheck: ["typecheck", "type-check"],
  lint: ["lint"],
  build: ["build"],
  test: ["test"]
};

/** Returns the first script name (in package.json) matching a recognized alias for `kind`, if any. */
export async function resolveScriptName(handle: RepositoryHandle, kind: VerificationKind): Promise<string | undefined> {
  let content: string;
  try {
    content = (await readRepositoryFile(handle, "package.json")).content;
  } catch {
    return undefined;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return undefined;
  }

  if (typeof parsed !== "object" || parsed === null || !("scripts" in parsed)) {
    return undefined;
  }
  const scripts = (parsed as { scripts?: unknown }).scripts;
  if (typeof scripts !== "object" || scripts === null) {
    return undefined;
  }

  for (const alias of SCRIPT_ALIASES[kind]) {
    if (typeof (scripts as Record<string, unknown>)[alias] === "string") {
      return alias;
    }
  }
  return undefined;
}
