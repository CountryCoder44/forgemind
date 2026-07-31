import type { FirebackConfig } from "./config.js";
import type { OllamaClient } from "./ollama-client.js";

export async function resolveModel(client: OllamaClient, config: FirebackConfig, modelOverride?: string): Promise<string> {
  if (modelOverride) return modelOverride;
  if (config.ollama.defaultModel) return config.ollama.defaultModel;

  const installed = await client.listModels();
  if (installed.length === 0) {
    throw new Error('No models are installed and none was specified. Run "ollama pull <model>" first.');
  }
  if (installed.length === 1 && installed[0]) {
    return installed[0].name;
  }
  throw new Error(
    `No model specified and multiple models are installed: ${installed.map((m) => m.name).join(", ")}. ` +
      'Pass --model <name>, or set "ollama.defaultModel" in fireback.config.json.'
  );
}
