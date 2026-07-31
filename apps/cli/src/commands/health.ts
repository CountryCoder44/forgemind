import type { OllamaClient } from "../ollama-client.js";

export async function runHealthCommand(client: OllamaClient): Promise<void> {
  const status = await client.healthCheck();
  if (status.ok) {
    console.log(`OK - ${status.message} (${status.baseUrl})`);
  } else {
    console.error(`NOT OK - ${status.message} (${status.baseUrl})`);
    process.exitCode = 1;
  }
}
