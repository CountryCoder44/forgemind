import type { FirebackConfig } from "@fireback/cli/dist/config.js";
import type { OllamaClient } from "@fireback/cli/dist/ollama-client.js";

/**
 * The VS Code extension host is a real Node.js process (unlike Electron's main process, it has no
 * special-module ESM-loader crash to work around), but this package is still built as CommonJS (the
 * long-standing, safest default for VS Code extensions) while @fireback/cli's compiled output is
 * ESM - so CJS still can't synchronously require() it. Every @fireback/cli import here is a
 * module-scope import() promise, the same pattern established in apps/desktop/src/main/*.
 */
const configModule = import("@fireback/cli/dist/config.js");
const ollamaClientModule = import("@fireback/cli/dist/ollama-client.js");

export async function buildClient(): Promise<{ client: OllamaClient; config: FirebackConfig }> {
  const { loadConfig } = await configModule;
  const { OllamaClient } = await ollamaClientModule;
  const config = await loadConfig();
  const client = new OllamaClient({ baseUrl: config.ollama.baseUrl, requestTimeoutMs: config.ollama.requestTimeoutMs });
  return { client, config };
}
