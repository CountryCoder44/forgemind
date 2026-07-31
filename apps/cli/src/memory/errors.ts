export class MemoryNotFoundError extends Error {
  constructor(public readonly id: number) {
    super(`No memory record with id ${id} was found.`);
    this.name = "MemoryNotFoundError";
  }
}

export class MemoryImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MemoryImportError";
  }
}

export class MemoryProposalGenerationError extends Error {
  constructor(
    public readonly attempts: number,
    public readonly lastRawResponse: string,
    cause: unknown
  ) {
    super(
      `Model did not produce a valid memory proposal after ${attempts} attempt(s): ${
        cause instanceof Error ? cause.message : String(cause)
      }`
    );
    this.name = "MemoryProposalGenerationError";
    this.cause = cause;
  }
}
