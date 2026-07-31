import { describe, expect, it, vi } from "vitest";
import { OllamaConnectionError, OllamaModelNotFoundError, OllamaResponseError, OllamaTimeoutError } from "../src/errors.js";
import { OllamaClient } from "../src/ollama-client.js";

function makeStreamResponse(lines: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) {
        controller.enqueue(encoder.encode(`${line}\n`));
      }
      controller.close();
    }
  });
  return new Response(stream, { status });
}

describe("OllamaClient.healthCheck", () => {
  it("reports ok when the server responds 200", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("Ollama is running", { status: 200 }));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const status = await client.healthCheck();
    expect(status).toEqual({ ok: true, message: "Ollama is running", baseUrl: "http://127.0.0.1:11434" });
  });

  it("reports not ok when the server responds with a non-2xx status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("bad gateway", { status: 502 }));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const status = await client.healthCheck();
    expect(status.ok).toBe(false);
  });

  it("throws OllamaConnectionError when the connection is refused", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await expect(client.healthCheck()).rejects.toThrow(OllamaConnectionError);
  });

  it("throws OllamaTimeoutError when the request is aborted", async () => {
    const abortError = Object.assign(new Error("The operation was aborted"), { name: "AbortError" });
    const fetchMock = vi.fn().mockRejectedValue(abortError);
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 50,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await expect(client.healthCheck()).rejects.toThrow(OllamaTimeoutError);
  });
});

describe("OllamaClient.listModels", () => {
  it("parses the installed model list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          models: [
            { name: "llama3.1", size: 4_700_000_000, modified_at: "2026-01-01T00:00:00Z" },
            { name: "qwen2.5-coder" }
          ]
        }),
        { status: 200 }
      )
    );
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const models = await client.listModels();
    expect(models).toEqual([
      { name: "llama3.1", sizeBytes: 4_700_000_000, modifiedAt: "2026-01-01T00:00:00Z" },
      { name: "qwen2.5-coder", sizeBytes: undefined, modifiedAt: undefined }
    ]);
  });

  it("throws OllamaResponseError on a non-ok status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("internal error", { status: 500 }));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await expect(client.listModels()).rejects.toThrow(OllamaResponseError);
  });
});

describe("OllamaClient.chatStream", () => {
  it("yields token events followed by a done event", async () => {
    const lines = [
      JSON.stringify({ model: "llama3.1", message: { role: "assistant", content: "Hel" }, done: false }),
      JSON.stringify({ model: "llama3.1", message: { role: "assistant", content: "lo" }, done: false }),
      JSON.stringify({ model: "llama3.1", done: true, eval_count: 2, total_duration: 12_345 })
    ];
    const fetchMock = vi.fn().mockResolvedValue(makeStreamResponse(lines));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const events = [];
    for await (const event of client.chatStream("llama3.1", [{ role: "user", content: "hi" }])) {
      events.push(event);
    }

    expect(events).toEqual([
      { type: "token", content: "Hel" },
      { type: "token", content: "lo" },
      { type: "done", fullContent: "Hello", evalCount: 2, totalDurationNs: 12_345 }
    ]);
  });

  it("throws OllamaModelNotFoundError when the model is not installed", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'model "phi4" not found, try pulling it first' }), { status: 404 })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: "llama3.1" }] }), { status: 200 }));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const stream = client.chatStream("phi4", [{ role: "user", content: "hi" }]);
    await expect(stream.next()).rejects.toThrow(OllamaModelNotFoundError);
  });

  it("throws OllamaConnectionError when the initial request fails to connect", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const stream = client.chatStream("llama3.1", [{ role: "user", content: "hi" }]);
    await expect(stream.next()).rejects.toThrow(OllamaConnectionError);
  });
});

describe("OllamaClient.embed", () => {
  it("returns one vector per input, in order", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ model: "nomic-embed-text", embeddings: [[0.1, 0.2], [0.3, 0.4]] }), {
        status: 200
      })
    );
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    const vectors = await client.embed("nomic-embed-text", ["hello", "world"]);
    expect(vectors).toEqual([[0.1, 0.2], [0.3, 0.4]]);

    const [, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(requestInit.body as string)).toEqual({
      model: "nomic-embed-text",
      input: ["hello", "world"]
    });
  });

  it("throws OllamaModelNotFoundError when the embedding model is not installed", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'model "nomic-embed-text" not found, try pulling it first' }), {
          status: 404
        })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [] }), { status: 200 }));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await expect(client.embed("nomic-embed-text", ["hello"])).rejects.toThrow(OllamaModelNotFoundError);
  });

  it("throws OllamaConnectionError when the connection is refused", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const client = new OllamaClient({
      baseUrl: "http://127.0.0.1:11434",
      requestTimeoutMs: 5000,
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await expect(client.embed("nomic-embed-text", ["hello"])).rejects.toThrow(OllamaConnectionError);
  });
});
