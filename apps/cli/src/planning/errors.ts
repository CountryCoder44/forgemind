export class PlanGenerationError extends Error {
  constructor(
    public readonly attempts: number,
    public readonly lastRawResponse: string,
    cause: unknown
  ) {
    super(
      `Model did not produce a valid task plan after ${attempts} attempt(s): ${
        cause instanceof Error ? cause.message : String(cause)
      }`
    );
    this.name = "PlanGenerationError";
    this.cause = cause;
  }
}
