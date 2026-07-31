/**
 * The JSON-shape/excerpt-quoting instructions are shared verbatim between `patch` and the repair
 * loop, since both ultimately request a PatchProposalSchema-shaped response - kept in one place so
 * the wording can never drift out of sync with what the two callers' role-specific framing needs.
 */
export const PATCH_JSON_INSTRUCTIONS = [
  "Respond with ONLY a single JSON object matching this exact shape - no markdown code fences, no commentary " +
    'before or after it: {"summary": string, "patches": [{"path": string (relative to the repository root), ' +
    '"originalExcerpt": string, "replacementExcerpt": string, "explanation": string, "confidence": "high" | ' +
    '"medium" | "low"}]}.',
  '"originalExcerpt" MUST be copied EXACTLY, character-for-character, from the REPOSITORY CONTEXT you were given - ' +
    "same whitespace, same indentation, no paraphrasing, no placeholders like \"...\". Keep each excerpt as SHORT " +
    "as possible while still uniquely identifying one location in the file (often a single line or a few lines) - " +
    "do not quote an entire function if only one line inside it needs to change. If a change requires inserting " +
    "new content, include a short anchor from the existing file in \"originalExcerpt\" and repeat that anchor plus " +
    'the new content in "replacementExcerpt". "replacementExcerpt" may be empty to represent a pure deletion. Use ' +
    "multiple separate patches for multiple unrelated changes rather than one large patch.",
  'Set "confidence" honestly: "high" only when you are quoting content you can see verbatim in the provided ' +
    'context and are confident the change is correct; "low" if you are inferring file contents you cannot fully ' +
    "see or are unsure the change is complete."
].join(" ");
