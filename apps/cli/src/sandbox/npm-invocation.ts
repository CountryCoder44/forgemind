import { existsSync } from "node:fs";
import path from "node:path";
import { NpmNotFoundError } from "./errors.js";

export interface ResolvedInvocation {
  executable: string;
  args: string[];
}

/**
 * On Windows, `npm` resolves to `npm.cmd`, and Node refuses to spawn .cmd files without
 * `shell: true` - which Node itself now warns is unsafe with array arguments (they're
 * concatenated, not escaped; see Node's DEP0190). The safe fix is to run npm's own bundled
 * `npm-cli.js` directly through the current `node.exe`, avoiding cmd.exe entirely.
 * On POSIX, `npm` is a real executable/shebang script, so no special handling is needed.
 */
export function resolveNpmRunInvocation(scriptName: string): ResolvedInvocation {
  if (process.platform === "win32") {
    const npmCliJs = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
    if (!existsSync(npmCliJs)) {
      throw new NpmNotFoundError();
    }
    return { executable: process.execPath, args: [npmCliJs, "run", scriptName] };
  }
  return { executable: "npm", args: ["run", scriptName] };
}
