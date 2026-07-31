import type { FirebackConfig } from "../config.js";
import type { OllamaClient } from "../ollama-client.js";
import { runAskStream, type AskCommandInput } from "./ask-stream.js";

export type { AskCommandInput } from "./ask-stream.js";

export async function runAskCommand(client: OllamaClient, config: FirebackConfig, input: AskCommandInput): Promise<void> {
  for await (const event of runAskStream(client, config, input)) {
    if (event.type === "context") {
      if (event.items.length === 0) {
        console.log("(no repository context matched this question; answering from the question alone)\n");
      } else {
        console.log("Context used:");
        for (const item of event.items) {
          console.log(`  - ${item.path}:${item.startLine}-${item.endLine} — ${item.reason}`);
        }
        console.log();
      }
    } else if (event.type === "token") {
      process.stdout.write(event.content);
    } else {
      process.stdout.write("\n");
    }
  }
}
