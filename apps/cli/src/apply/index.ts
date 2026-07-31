export {
  WorkingTreeDirtyError,
  TooManyChangedFilesError,
  ApplySessionNotFoundError,
  InvalidPatchProposalFileError
} from "./errors.js";
export {
  getCurrentCommit,
  isWorkingTreeClean,
  createWorktree,
  removeWorktree,
  deleteBranch,
  commitAll,
  diffCommits
} from "./git-worktree.js";
export { SavedPatchProposalSchema, SavedPatchSchema, type SavedPatchProposalFile } from "./saved-proposal-schema.js";
export { checkParses, type ParseCheckResult } from "./validate-parse.js";
export { applyValidatedPatchesToWorktree, type ApplyToWorktreeResult } from "./apply-to-worktree.js";
export { applyPatchProposal, discardApplySession, type ApplyOptions, type ApplyResult } from "./apply-session.js";
