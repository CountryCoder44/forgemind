import type { AskEvent, ExplicitContextInput } from "@fireback/cli/dist/commands/ask-stream.js";
import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";

const askStreamModule = import("@fireback/cli/dist/commands/ask-stream.js");

export async function* streamAsk(
  client: OllamaClient,
  config: FirebackConfig,
  prompt: string,
  repoOverride: string,
  explicitContext?: ExplicitContextInput[]
): AsyncGenerator<AskEvent, void, void> {
  const { runAskStream } = await askStreamModule;
  yield* runAskStream(client, config, { prompt, repoOverride, explicitContext });
}
