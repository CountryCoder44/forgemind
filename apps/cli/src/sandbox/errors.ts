export class NoScriptConfiguredError extends Error {
  constructor(public readonly kind: string) {
    super(`No "${kind}" script (or recognized alias) was found in package.json. Add one to use this command.`);
    this.name = "NoScriptConfiguredError";
  }
}

export class NpmNotFoundError extends Error {
  constructor() {
    super(
      "Could not locate npm's bundled CLI script (node_modules/npm/bin/npm-cli.js) next to the current Node.js installation."
    );
    this.name = "NpmNotFoundError";
  }
}

export class CommandCancelledError extends Error {
  constructor(public readonly command: string) {
    super(`"${command}" was cancelled.`);
    this.name = "CommandCancelledError";
  }
}
