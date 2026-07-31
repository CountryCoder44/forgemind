import { promises as fs } from "node:fs";
import path from "node:path";
import type { Patch } from "../patching/patch-schema.js";
import { validatePatchProposal, type PatchValidationResult } from "../patching/validate-patch.js";
import type { RepositoryHandle } from "../repository/types.js";
import { checkParses } from "./validate-parse.js";

export interface ApplyToWorktreeResult {
  appliedPaths: string[];
  skipped: PatchValidationResult[];
  parseWarnings: { path: string }[];
}

/**
 * Re-validates `patches` against `worktreeHandle`'s current content and writes the still-valid
 * ones to disk (does not commit - callers decide the commit message, since the initial apply and
 * a repair attempt want different wording for the same underlying write-and-check operation).
 */
export async function applyValidatedPatchesToWorktree(
  worktreeHandle: RepositoryHandle,
  patches: Patch[]
): Promise<ApplyToWorktreeResult> {
  const results = await validatePatchProposal(worktreeHandle, patches);
  const skipped = results.filter((r) => r.status !== "valid");

  const finalContentByPath = new Map<string, string>();
  for (const result of results) {
    if (result.status === "valid" && result.newContent !== undefined) {
      finalContentByPath.set(result.patch.path, result.newContent);
    }
  }

  const parseWarnings: { path: string }[] = [];
  for (const [relativePath, content] of finalContentByPath) {
    const absolutePath = path.join(worktreeHandle.rootPath, relativePath);
    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, content, "utf8");

    const parseCheck = checkParses(relativePath, content);
    if (parseCheck.checked && parseCheck.hasErrors) {
      parseWarnings.push({ path: relativePath });
    }
  }

  return { appliedPaths: Array.from(finalContentByPath.keys()), skipped, parseWarnings };
}
