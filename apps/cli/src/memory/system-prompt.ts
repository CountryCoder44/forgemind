import { MEMORY_CATEGORIES } from "../database/memories.js";

/**
 * Shared JSON-shape instructions for turning a freeform user note into a single structured memory
 * proposal - kept separate so its wording can never drift from MemoryProposalSchema, mirroring
 * patching/system-prompt.ts's PATCH_JSON_INSTRUCTIONS.
 */
export const MEMORY_JSON_INSTRUCTIONS =
  "Respond with ONLY a single JSON object matching this exact shape - no markdown code fences, no commentary " +
  'before or after it: {"category": string (exactly one of: ' +
  MEMORY_CATEGORIES.join(", ") +
  '), "text": string (a single clear, self-contained statement of the fact/rule/decision - rewrite the user\'s ' +
  'note for clarity if needed, but do not invent details it did not include), "relatedFiles": string[] (paths ' +
  'mentioned or clearly implied by the note; empty array if none), "confidence": "high" | "medium" | "low" ' +
  '(optional - your confidence that this note was categorized and captured correctly)}.';

export const MEMORY_SUGGEST_SYSTEM_PROMPT = [
  "You are a local coding assistant helping the user turn a short freeform note into a single persistent project " +
    "memory record, for a single Git repository on the user's own machine. This record will only be saved if the " +
    "user explicitly approves it afterward - you are proposing, not deciding.",
  "Classify the note into exactly one of the fixed categories provided below, and rewrite it as a single clear, " +
    "self-contained statement suitable for showing to a future assistant working on this repository. Do not expand " +
    "the note's scope or invent specifics (file names, tool choices, etc.) it did not mention.",
  MEMORY_JSON_INSTRUCTIONS
].join(" ");
