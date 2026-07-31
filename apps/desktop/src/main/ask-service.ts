import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";
import type { AskStreamEvent } from "../shared/ipc-types.js";
import { getCurrentDefaultModel } from "./repository-service.js";

// See repository-service.ts for why @fireback/cli's ESM output must be loaded via dynamic import().
const askStreamModule = import("@fireback/cli/dist/commands/ask-stream.js");

/**
 * Thin adapter over the CLI's runAskStream: same DI shape (client/config passed in, not
 * constructed here) so this stays directly testable with a mocked OllamaClient, and trims each
 * event down to what's actually sent over IPC (e.g. dropping raw file content/hashes the renderer
 * doesn't need for a "Context used" list). Uses the current project's stored model override
 * (Model Settings), if one is set, the same way a --model flag would for the CLI.
 */
export async function* streamAsk(
  client: OllamaClient,
  config: FirebackConfig,
  prompt: string
): AsyncGenerator<AskStreamEvent, void, void> {
  const { runAskStream } = await askStreamModule;
  const modelOverride = await getCurrentDefaultModel();

  for await (const event of runAskStream(client, config, { prompt, modelOverride })) {
    if (event.type === "context") {
      yield {
        type: "context",
        items: event.items.map((item) => ({
          path: item.path,
          startLine: item.startLine,
          endLine: item.endLine,
          reason: item.reason
        }))
      };
    } else if (event.type === "token") {
      yield { type: "token", content: event.content };
    } else {
      yield { type: "done", model: event.model, responseChars: event.responseChars, durationMs: event.durationMs };
    }
  }
}
