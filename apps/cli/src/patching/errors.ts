export class PatchProposalGenerationError extends Error {
  constructor(
    public readonly attempts: number,
    public readonly lastRawResponse: string,
    cause: unknown
  ) {
    super(
      `Model did not produce a valid patch proposal after ${attempts} attempt(s): ${
        cause instanceof Error ? cause.message : String(cause)
      }`
    );
    this.name = "PatchProposalGenerationError";
    this.cause = cause;
  }
}
