/** Thrown when the Ollama server cannot be reached at all (refused, DNS, etc). */
export class OllamaConnectionError extends Error {
  constructor(
    public readonly baseUrl: string,
    cause: unknown
  ) {
    super(`Could not connect to Ollama at ${baseUrl}. Is the Ollama server running?`);
    this.name = "OllamaConnectionError";
    this.cause = cause;
  }
}

/** Thrown when a request does not complete within the configured timeout. */
export class OllamaTimeoutError extends Error {
  constructor(public readonly timeoutMs: number) {
    super(`Request to Ollama timed out after ${timeoutMs}ms.`);
    this.name = "OllamaTimeoutError";
  }
}

/** Thrown when the requested model is not installed locally. */
export class OllamaModelNotFoundError extends Error {
  constructor(
    public readonly model: string,
    public readonly availableModels: string[]
  ) {
    super(
      availableModels.length > 0
        ? `Model "${model}" is not installed. Installed models: ${availableModels.join(", ")}.`
        : `Model "${model}" is not installed, and no models are currently installed. Run "ollama pull ${model}" first.`
    );
    this.name = "OllamaModelNotFoundError";
  }
}

/** Thrown when Ollama responds with a non-ok status that isn't a recognized "model not found" case. */
export class OllamaResponseError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string
  ) {
    super(`Ollama responded with status ${status}: ${body}`);
    this.name = "OllamaResponseError";
  }
}
