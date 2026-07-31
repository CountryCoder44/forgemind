import type { OllamaClient } from "../ollama-client.js";

export async function runModelsCommand(client: OllamaClient): Promise<void> {
  const models = await client.listModels();
  if (models.length === 0) {
    console.log('No models installed. Run "ollama pull <model>" to install one.');
    return;
  }
  console.log(`Installed models (${models.length}):`);
  for (const model of models) {
    const size = model.sizeBytes ? ` (${formatBytes(model.sizeBytes)})` : "";
    console.log(`  - ${model.name}${size}`);
  }
}

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}
