import { z } from "zod";

/** Shape of a single entry returned by Ollama's GET /api/tags */
export const OllamaTagSchema = z.object({
  name: z.string(),
  model: z.string().optional(),
  modified_at: z.string().optional(),
  size: z.number().optional(),
  digest: z.string().optional()
});

export const OllamaTagsResponseSchema = z.object({
  models: z.array(OllamaTagSchema)
});

/** One newline-delimited JSON chunk from POST /api/chat with stream: true */
export const OllamaChatChunkSchema = z.object({
  model: z.string(),
  created_at: z.string().optional(),
  message: z
    .object({
      role: z.string(),
      content: z.string()
    })
    .optional(),
  done: z.boolean(),
  done_reason: z.string().optional(),
  total_duration: z.number().optional(),
  eval_count: z.number().optional()
});
export type OllamaChatChunk = z.infer<typeof OllamaChatChunkSchema>;

/** Error body Ollama returns for 4xx/5xx responses, e.g. unknown model */
export const OllamaErrorResponseSchema = z.object({
  error: z.string()
});

/** Response shape for POST /api/embed */
export const OllamaEmbedResponseSchema = z.object({
  model: z.string().optional(),
  embeddings: z.array(z.array(z.number()))
});

/** Domain-level types used by the CLI, decoupled from Ollama's wire format */
export interface ModelSummary {
  name: string;
  sizeBytes?: number;
  modifiedAt?: string;
}

export interface HealthStatus {
  ok: boolean;
  message: string;
  baseUrl: string;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export type ChatStreamEvent =
  | { type: "token"; content: string }
  | { type: "done"; fullContent: string; evalCount?: number; totalDurationNs?: number };

/** Narrow capability retrieval code depends on, so it can be tested without a real Ollama HTTP client. */
export interface EmbeddingProvider {
  embed(model: string, inputs: string[]): Promise<number[][]>;
}

/** Narrow capability planning code depends on, so it can be tested without a real Ollama HTTP client. */
export interface ChatProvider {
  chatStream(
    model: string,
    messages: ChatMessage[],
    options?: { format?: "json" | Record<string, unknown> }
  ): AsyncGenerator<ChatStreamEvent, void, void>;
}
