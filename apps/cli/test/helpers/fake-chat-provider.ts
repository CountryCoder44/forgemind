import type { ChatMessage, ChatProvider, ChatStreamEvent } from "../../src/types.js";

/** Deterministic stand-in for OllamaClient: returns one scripted full response per call, in order. */
export function createFakeChatProvider(responses: string[]): ChatProvider & { calls: ChatMessage[][] } {
  const calls: ChatMessage[][] = [];
  let index = 0;
  return {
    calls,
    async *chatStream(_model: string, messages: ChatMessage[]): AsyncGenerator<ChatStreamEvent, void, void> {
      calls.push(messages);
      const content = responses[Math.min(index, responses.length - 1)] ?? "";
      index += 1;
      yield { type: "done", fullContent: content };
    }
  };
}
