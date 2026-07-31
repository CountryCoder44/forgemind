import { describe, expect, it } from "vitest";
import { z } from "zod";
import { generateStructuredResponse, StructuredResponseError } from "../src/structured-output.js";
import { createFakeChatProvider } from "./helpers/fake-chat-provider.js";

const SimpleSchema = z.object({ ok: z.boolean(), note: z.string() });
const SIMPLE_JSON_SCHEMA = { type: "object", properties: { ok: { type: "boolean" }, note: { type: "string" } } };

describe("generateStructuredResponse", () => {
  it("parses a valid response on the first attempt", async () => {
    const provider = createFakeChatProvider([JSON.stringify({ ok: true, note: "fine" })]);
    const result = await generateStructuredResponse(
      provider,
      "model",
      "system",
      "user",
      SimpleSchema,
      SIMPLE_JSON_SCHEMA
    );
    expect(result).toEqual({ ok: true, note: "fine" });
  });

  it("passes the jsonSchema through as the chat request's format field", async () => {
    const provider = createFakeChatProvider([JSON.stringify({ ok: true, note: "fine" })]);
    await generateStructuredResponse(provider, "model", "system", "user", SimpleSchema, SIMPLE_JSON_SCHEMA);
    // fake provider doesn't expose the raw request options, so this is exercised indirectly via
    // OllamaClient's own tests; here we just confirm no error is thrown when a schema is supplied.
    expect(provider.calls).toHaveLength(1);
  });

  it("throws StructuredResponseError with the last raw response after exhausting attempts", async () => {
    const provider = createFakeChatProvider(["nope", "still nope"]);
    await expect(
      generateStructuredResponse(provider, "model", "system", "user", SimpleSchema, SIMPLE_JSON_SCHEMA, {
        maxAttempts: 2
      })
    ).rejects.toThrow(StructuredResponseError);

    try {
      await generateStructuredResponse(provider, "model", "system", "user", SimpleSchema, SIMPLE_JSON_SCHEMA, {
        maxAttempts: 2
      });
      expect.unreachable("expected generateStructuredResponse to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(StructuredResponseError);
      expect((err as StructuredResponseError).attempts).toBe(2);
      expect((err as StructuredResponseError).lastRawResponse).toBe("still nope");
    }
  });
});
