import type { z } from "zod";
import { extractJsonObject } from "./planning/json-extraction.js";
import type { ChatMessage, ChatProvider } from "./types.js";

export class StructuredResponseError extends Error {
  constructor(
    public readonly attempts: number,
    public readonly lastRawResponse: string,
    cause: unknown
  ) {
    super(
      `Model did not produce a valid response after ${attempts} attempt(s): ${
        cause instanceof Error ? cause.message : String(cause)
      }`
    );
    this.name = "StructuredResponseError";
    this.cause = cause;
  }
}

const DEFAULT_MAX_ATTEMPTS = 3;

/**
 * Requests a response matching `schema`, constraining generation with `jsonSchema` (Ollama's
 * structured-outputs `format` field) and validating the result with `schema` regardless - local
 * models don't always honor the constraint. On failure, the validation error is sent back to the
 * model as a correction request, up to `maxAttempts` total tries.
 */
export async function generateStructuredResponse<T>(
  client: ChatProvider,
  model: string,
  systemPrompt: string,
  userMessage: string,
  schema: z.ZodType<T>,
  jsonSchema: Record<string, unknown>,
  options: { maxAttempts?: number } = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userMessage }
  ];

  let lastError: unknown;
  let lastRaw = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let fullContent = "";
    for await (const event of client.chatStream(model, messages, { format: jsonSchema })) {
      if (event.type === "done") {
        fullContent = event.fullContent;
      }
    }
    lastRaw = fullContent;

    try {
      const parsed: unknown = JSON.parse(extractJsonObject(fullContent));
      return schema.parse(parsed);
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts) break;
      messages.push({ role: "assistant", content: fullContent });
      messages.push({
        role: "user",
        content:
          "Your last response was not valid JSON matching the required schema. " +
          `Error: ${err instanceof Error ? err.message : String(err)}. ` +
          "Respond again with ONLY a single valid JSON object matching the schema - no commentary, no markdown code fences."
      });
    }
  }

  throw new StructuredResponseError(maxAttempts, lastRaw, lastError);
}
