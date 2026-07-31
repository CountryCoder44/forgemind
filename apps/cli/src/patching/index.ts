export { PatchSchema, PatchProposalSchema, PATCH_PROPOSAL_JSON_SCHEMA, type Patch, type PatchProposal } from "./patch-schema.js";
export { PatchProposalGenerationError } from "./errors.js";
export { generatePatchProposal } from "./generate-proposal.js";
export { validatePatch, validatePatchProposal, type PatchStatus, type PatchValidationResult } from "./validate-patch.js";
export { runApprovalLoop, type ApprovalPrompt, type ApprovalOutcome } from "./approval.js";
export { savePatchProposal, type SavedPatchProposal, type SavedPatch } from "./save-patch-proposal.js";
export { renderPatchResultForConsole, renderProposalSummaryForConsole } from "./render-console.js";
