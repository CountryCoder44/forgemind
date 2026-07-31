import {
  OllamaConnectionError,
  OllamaModelNotFoundError,
  OllamaResponseError,
  OllamaTimeoutError
} from "./errors.js";
import {
  OllamaChatChunkSchema,
  OllamaEmbedResponseSchema,
  OllamaErrorResponseSchema,
  OllamaTagsResponseSchema,
  type ChatMessage,
  type ChatProvider,
  type ChatStreamEvent,
  type EmbeddingProvider,
  type HealthStatus,
  type ModelSummary
} from "./types.js";

export interface OllamaClientOptions {
  baseUrl: string;
  requestTimeoutMs: number;
  /** Injectable for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
}

export class OllamaClient implements EmbeddingProvider, ChatProvider {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OllamaClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.requestTimeoutMs = options.requestTimeoutMs;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async healthCheck(): Promise<HealthStatus> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/`, { signal: controller.signal });
      const text = await response.text();
      if (!response.ok) {
        return { ok: false, message: `Ollama responded with status ${response.status}`, baseUrl: this.baseUrl };
      }
      return { ok: true, message: text.trim() || "Ollama is running", baseUrl: this.baseUrl };
    } catch (err) {
      throw this.normalizeError(err);
    } finally {
      clearTimeout(timer);
    }
  }

  async listModels(): Promise<ModelSummary[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/tags`, { signal: controller.signal });
      const bodyText = await response.text();
      if (!response.ok) {
        throw new OllamaResponseError(response.status, bodyText);
      }
      const parsed = OllamaTagsResponseSchema.parse(JSON.parse(bodyText));
      return parsed.models.map((m) => ({
        name: m.name,
        sizeBytes: m.size,
        modifiedAt: m.modified_at
      }));
    } catch (err) {
      if (err instanceof OllamaResponseError) throw err;
      throw this.normalizeError(err);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Embeds a batch of texts with `model`, returning one vector per input in the same order. */
  async embed(model: string, inputs: string[]): Promise<number[][]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/embed`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, input: inputs }),
        signal: controller.signal
      });
      const bodyText = await response.text();
      if (!response.ok) {
        const parsedError = this.tryParseErrorMessage(bodyText);
        if (parsedError && /not found/i.test(parsedError)) {
          const available = await this.listModels()
            .then((models) => models.map((m) => m.name))
            .catch(() => []);
          throw new OllamaModelNotFoundError(model, available);
        }
        throw new OllamaResponseError(response.status, parsedError ?? bodyText);
      }
      return OllamaEmbedResponseSchema.parse(JSON.parse(bodyText)).embeddings;
    } catch (err) {
      if (err instanceof OllamaResponseError || err instanceof OllamaModelNotFoundError) throw err;
      throw this.normalizeError(err);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Streams a chat completion for `model`, yielding one event per token and a final "done" event.
   * `format` is passed through to Ollama as-is: "json" forces syntactically valid JSON, or a JSON
   * Schema object constrains the response to that shape (Ollama's structured-outputs feature).
   */
  async *chatStream(
    model: string,
    messages: ChatMessage[],
    options: { format?: "json" | Record<string, unknown> } = {}
  ): AsyncGenerator<ChatStreamEvent, void, void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, messages, stream: true, format: options.format }),
        signal: controller.signal
      });
    } catch (err) {
      clearTimeout(timer);
      throw this.normalizeError(err);
    }

    if (!response.ok) {
      clearTimeout(timer);
      const bodyText = await response.text();
      const parsedError = this.tryParseErrorMessage(bodyText);
      if (parsedError && /not found/i.test(parsedError)) {
        const available = await this.listModels()
          .then((models) => models.map((m) => m.name))
          .catch(() => []);
        throw new OllamaModelNotFoundError(model, available);
      }
      throw new OllamaResponseError(response.status, parsedError ?? bodyText);
    }

    if (!response.body) {
      clearTimeout(timer);
      throw new OllamaResponseError(response.status, "Response had no body");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullContent = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex >= 0) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (line) {
            const chunk = OllamaChatChunkSchema.parse(JSON.parse(line));
            if (chunk.message?.content) {
              fullContent += chunk.message.content;
              yield { type: "token", content: chunk.message.content };
            }
            if (chunk.done) {
              yield { type: "done", fullContent, evalCount: chunk.eval_count, totalDurationNs: chunk.total_duration };
              return;
            }
          }
          newlineIndex = buffer.indexOf("\n");
        }
      }
    } catch (err) {
      throw this.normalizeError(err);
    } finally {
      clearTimeout(timer);
    }
  }

  private tryParseErrorMessage(bodyText: string): string | undefined {
    try {
      return OllamaErrorResponseSchema.parse(JSON.parse(bodyText)).error;
    } catch {
      return undefined;
    }
  }

  private normalizeError(err: unknown): Error {
    if (err && typeof err === "object" && (err as { name?: string }).name === "AbortError") {
      return new OllamaTimeoutError(this.requestTimeoutMs);
    }
    if (err instanceof TypeError) {
      return new OllamaConnectionError(this.baseUrl, err);
    }
    if (err instanceof Error) {
      return err;
    }
    return new OllamaConnectionError(this.baseUrl, err);
  }
}
