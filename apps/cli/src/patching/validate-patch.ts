import { createPatch } from "diff";
import { IgnoredFileError } from "../repository/errors.js";
import { readRepositoryFile } from "../repository/read-file.js";
import type { RepositoryHandle } from "../repository/types.js";
import type { Patch } from "./patch-schema.js";

export type PatchStatus = "valid" | "stale" | "ambiguous" | "not-found" | "ignored";

export interface PatchValidationResult {
  patch: Patch;
  status: PatchStatus;
  reason?: string;
  diff?: string;
  newContent?: string;
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

/**
 * Validates one patch against the repository's *current* state (not whatever state it was
 * generated against) and, if valid, produces a unified diff. `currentContentOverride` lets a
 * multi-patch proposal chain later patches to the same file against earlier ones already applied
 * in this validation pass, rather than re-reading stale content from disk for each one.
 */
export async function validatePatch(
  handle: RepositoryHandle,
  patch: Patch,
  currentContentOverride?: string
): Promise<PatchValidationResult> {
  let fileContent: string;
  if (currentContentOverride !== undefined) {
    fileContent = currentContentOverride;
  } else {
    try {
      fileContent = (await readRepositoryFile(handle, patch.path)).content;
    } catch (err) {
      if (err instanceof IgnoredFileError) {
        return {
          patch,
          status: "ignored",
          reason: `"${patch.path}" is excluded by ignore rules and cannot be modified.`
        };
      }
      return {
        patch,
        status: "not-found",
        reason: `"${patch.path}" does not exist or could not be read: ${(err as Error).message}`
      };
    }
  }

  const occurrences = countOccurrences(fileContent, patch.originalExcerpt);
  if (occurrences === 0) {
    return {
      patch,
      status: "stale",
      reason:
        "The expected original content was not found in the current file - it may have changed " +
        "since this patch was proposed, or the model may have misquoted it."
    };
  }
  if (occurrences > 1) {
    return {
      patch,
      status: "ambiguous",
      reason: `The expected original content appears ${occurrences} times in the file - cannot safely determine which occurrence to replace.`
    };
  }

  const newContent = fileContent.replace(patch.originalExcerpt, patch.replacementExcerpt);
  const diff = createPatch(patch.path, fileContent, newContent, "current", "proposed");
  return { patch, status: "valid", diff, newContent };
}

/**
 * Validates every patch in a proposal, chaining patches that target the same file so a second
 * patch to a file is checked against the *result* of an earlier valid patch to that same file,
 * not against stale on-disk content.
 */
export async function validatePatchProposal(handle: RepositoryHandle, patches: Patch[]): Promise<PatchValidationResult[]> {
  const results: PatchValidationResult[] = [];
  const workingContent = new Map<string, string>();

  for (const patch of patches) {
    const result = await validatePatch(handle, patch, workingContent.get(patch.path));
    results.push(result);
    if (result.status === "valid" && result.newContent !== undefined) {
      workingContent.set(patch.path, result.newContent);
    }
  }

  return results;
}
