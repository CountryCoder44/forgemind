export class RepositoryNotFoundError extends Error {
  constructor(public readonly path: string) {
    super(`"${path}" does not exist or is not a directory.`);
    this.name = "RepositoryNotFoundError";
  }
}

export class NotAGitRepositoryError extends Error {
  constructor(public readonly path: string) {
    super(`"${path}" is not inside a Git repository. Fireback only operates on Git repositories.`);
    this.name = "NotAGitRepositoryError";
  }
}

export class PathTraversalError extends Error {
  constructor(public readonly requestedPath: string) {
    super(`"${requestedPath}" resolves outside the repository root and was rejected.`);
    this.name = "PathTraversalError";
  }
}

export class SymlinkEscapeError extends Error {
  constructor(public readonly requestedPath: string) {
    super(`"${requestedPath}" is a symlink that resolves outside the repository root and was rejected.`);
    this.name = "SymlinkEscapeError";
  }
}

export class IgnoredFileError extends Error {
  constructor(public readonly requestedPath: string) {
    super(`"${requestedPath}" is excluded by ignore rules and cannot be read.`);
    this.name = "IgnoredFileError";
  }
}

export class BinaryFileError extends Error {
  constructor(public readonly requestedPath: string) {
    super(`"${requestedPath}" appears to be a binary file and was not read.`);
    this.name = "BinaryFileError";
  }
}

export class FileTooLargeError extends Error {
  constructor(
    public readonly requestedPath: string,
    public readonly sizeBytes: number,
    public readonly maxBytes: number
  ) {
    super(`"${requestedPath}" is ${sizeBytes} bytes, which exceeds the ${maxBytes}-byte read limit.`);
    this.name = "FileTooLargeError";
  }
}

export class NotAFileError extends Error {
  constructor(public readonly requestedPath: string) {
    super(`"${requestedPath}" is not a regular file.`);
    this.name = "NotAFileError";
  }
}
