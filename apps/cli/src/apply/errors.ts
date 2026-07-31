export class WorkingTreeDirtyError extends Error {
  constructor(public readonly repoPath: string) {
    super(
      `"${repoPath}" has uncommitted changes. Commit or stash them first, or pass --allow-dirty to proceed anyway.`
    );
    this.name = "WorkingTreeDirtyError";
  }
}

export class TooManyChangedFilesError extends Error {
  constructor(
    public readonly fileCount: number,
    public readonly maxFiles: number
  ) {
    super(`This patch set would change ${fileCount} file(s), which exceeds the configured limit of ${maxFiles}.`);
    this.name = "TooManyChangedFilesError";
  }
}

export class ApplySessionNotFoundError extends Error {
  constructor(public readonly sessionId: number) {
    super(`No apply session with id ${sessionId} was found.`);
    this.name = "ApplySessionNotFoundError";
  }
}

export class InvalidPatchProposalFileError extends Error {
  constructor(
    public readonly filePath: string,
    cause: unknown
  ) {
    super(
      `"${filePath}" is not a valid Fireback patch proposal file: ${cause instanceof Error ? cause.message : String(cause)}`
    );
    this.name = "InvalidPatchProposalFileError";
  }
}
