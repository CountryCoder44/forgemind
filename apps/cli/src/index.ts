#!/usr/bin/env node
import * as readline from "node:readline/promises";
import { Command } from "commander";
import { ApplySessionNotFoundError, InvalidPatchProposalFileError, TooManyChangedFilesError, WorkingTreeDirtyError } from "./apply/index.js";
import { runApplyCommand } from "./commands/apply.js";
import { runAskCommand } from "./commands/ask.js";
import { runAuditCommand } from "./commands/audit.js";
import { runCatCommand } from "./commands/cat.js";
import { runDiscardCommand } from "./commands/discard.js";
import { runEmbedCommand } from "./commands/embed.js";
import { runGitDiffCommand, runGitStatusCommand } from "./commands/git-readonly.js";
import { runHealthCommand } from "./commands/health.js";
import { runIndexCommand } from "./commands/index-repo.js";
import { runIndexStatusCommand } from "./commands/index-status.js";
import { runLsCommand } from "./commands/ls.js";
import { runMapCommand } from "./commands/map.js";
import {
  runMemoryAddCommand,
  runMemoryDeleteCommand,
  runMemoryEditCommand,
  runMemoryExportCommand,
  runMemoryForgetCommand,
  runMemoryImportCommand,
  runMemoryListCommand,
  runMemoryReactivateCommand,
  runMemoryShowCommand,
  runMemorySuggestCommand
} from "./commands/memory.js";
import { runModelsCommand } from "./commands/models.js";
import { runOpenCommand } from "./commands/open.js";
import { runPatchCommand } from "./commands/patch.js";
import { runPlanCommand } from "./commands/plan.js";
import { RepairSessionDiscardedError, runRepairCommand } from "./commands/repair.js";
import { runSearchCommand } from "./commands/search.js";
import { runSessionsCommand } from "./commands/sessions.js";
import { runVerificationCliCommand } from "./commands/verify.js";
import { ConfigValidationError, loadConfig, type FirebackConfig } from "./config.js";
import { MEMORY_CATEGORIES, type MemoryCategory, type MemoryConfidence } from "./database/index.js";
import { MemoryImportError, MemoryNotFoundError, MemoryProposalGenerationError } from "./memory/index.js";
import { OllamaClient } from "./ollama-client.js";
import type { ApprovalPrompt } from "./patching/approval.js";
import { PatchProposalGenerationError } from "./patching/errors.js";
import { PlanGenerationError } from "./planning/errors.js";
import {
  NotAGitRepositoryError,
  RepositoryNotFoundError
} from "./repository/errors.js";
import { CommandCancelledError, NoScriptConfiguredError, NpmNotFoundError } from "./sandbox/index.js";

const MEMORY_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

function parseMemoryCategory(raw: string): MemoryCategory {
  if (!(MEMORY_CATEGORIES as readonly string[]).includes(raw)) {
    throw new Error(`--category must be one of: ${MEMORY_CATEGORIES.join(", ")} - got "${raw}"`);
  }
  return raw as MemoryCategory;
}

function parseMemoryConfidence(raw: string | undefined): MemoryConfidence | undefined {
  if (raw === undefined) return undefined;
  if (!(MEMORY_CONFIDENCE_LEVELS as readonly string[]).includes(raw)) {
    throw new Error(`--confidence must be one of: ${MEMORY_CONFIDENCE_LEVELS.join(", ")} - got "${raw}"`);
  }
  return raw as MemoryConfidence;
}

function parseRelatedFiles(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseMemoryFormat(raw: string): "json" | "markdown" {
  if (raw !== "json" && raw !== "markdown") {
    throw new Error(`--format must be one of: json, markdown - got "${raw}"`);
  }
  return raw;
}

interface GlobalOptions {
  config?: string;
  baseUrl?: string;
  timeout?: string;
  repo?: string;
}

async function buildConfig(opts: GlobalOptions): Promise<FirebackConfig> {
  const fileConfig = await loadConfig({ configPath: opts.config });
  const baseUrl = opts.baseUrl ?? fileConfig.ollama.baseUrl;
  const requestTimeoutMs = opts.timeout ? Number(opts.timeout) : fileConfig.ollama.requestTimeoutMs;

  if (opts.timeout && (!Number.isFinite(requestTimeoutMs) || requestTimeoutMs <= 0)) {
    throw new Error(`--timeout must be a positive number, got "${opts.timeout}"`);
  }

  return {
    ollama: { ...fileConfig.ollama, baseUrl, requestTimeoutMs },
    context: fileConfig.context,
    commands: fileConfig.commands
  };
}

async function buildClient(opts: GlobalOptions): Promise<{ client: OllamaClient; config: FirebackConfig }> {
  const config = await buildConfig(opts);
  const client = new OllamaClient({ baseUrl: config.ollama.baseUrl, requestTimeoutMs: config.ollama.requestTimeoutMs });
  return { client, config };
}

/** Wires an injectable approval prompt (real readline) and Ctrl+C -> AbortSignal cancellation. */
async function withApprovalAndCancellation(run: (prompt: ApprovalPrompt, signal: AbortSignal) => Promise<void>): Promise<void> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  const onSigint = () => {
    console.log("\nCancelling...");
    controller.abort();
  };
  process.once("SIGINT", onSigint);
  try {
    await run((question) => rl.question(question), controller.signal);
  } finally {
    process.removeListener("SIGINT", onSigint);
    rl.close();
  }
}

const program = new Command();

program
  .name("fireback")
  .description("Fireback local coding assistant CLI (Milestone 9: persistent project memory)")
  .option("--config <path>", "path to a fireback.config.json file")
  .option("--base-url <url>", "override the configured Ollama base URL")
  .option("--timeout <ms>", "override the configured request timeout in milliseconds")
  .option("--repo <path>", "operate on this repository instead of the last-opened one");

program
  .command("open <path>")
  .description("Open a Git repository and make it the current repository for future commands")
  .action(async (repoPath: string) => {
    await runOpenCommand(repoPath);
  });

program
  .command("ls [subpath]")
  .description("List directory contents in the current repository")
  .action(async (subpath: string | undefined) => {
    await runLsCommand(program.opts<GlobalOptions>().repo, subpath ?? "");
  });

program
  .command("search <query...>")
  .description("Search file contents in the current repository (plain substring, case-insensitive)")
  .action(async (queryParts: string[]) => {
    await runSearchCommand(program.opts<GlobalOptions>().repo, queryParts.join(" "));
  });

program
  .command("cat <file>")
  .description("Print the contents of a file in the current repository")
  .action(async (file: string) => {
    await runCatCommand(program.opts<GlobalOptions>().repo, file);
  });

program
  .command("map")
  .description("Print a directory/file tree of the current repository")
  .action(async () => {
    await runMapCommand(program.opts<GlobalOptions>().repo);
  });

program
  .command("index")
  .description("Incrementally index the current repository: hashes, languages, symbols, imports")
  .action(async () => {
    await runIndexCommand(program.opts<GlobalOptions>().repo, false);
  });

program
  .command("reindex")
  .description("Force a full reindex of the current repository, ignoring cached hashes/mtimes")
  .action(async () => {
    await runIndexCommand(program.opts<GlobalOptions>().repo, true);
  });

program
  .command("index-status")
  .description("Show index statistics for the current repository without scanning it")
  .action(async () => {
    await runIndexStatusCommand(program.opts<GlobalOptions>().repo);
  });

program
  .command("embed")
  .description("Compute/refresh semantic embeddings for the current repository's chunks")
  .option("--force", "re-embed every chunk, ignoring the embedded-content-hash fast path", false)
  .action(async (cmdOpts: { force: boolean }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const { client, config } = await buildClient(globalOpts);
    await runEmbedCommand(client, config, globalOpts.repo, cmdOpts.force);
  });

program
  .command("audit")
  .description("Show or clear the local audit log of past questions and the context they used")
  .option("--limit <n>", "number of recent entries to show", "20")
  .option("--clear", "delete the audit log", false)
  .action(async (cmdOpts: { limit: string; clear: boolean }) => {
    await runAuditCommand(cmdOpts.clear ? "clear" : "show", Number(cmdOpts.limit));
  });

program
  .command("health")
  .description("Check whether the configured Ollama server is reachable")
  .action(async () => {
    const { client } = await buildClient(program.opts<GlobalOptions>());
    await runHealthCommand(client);
  });

program
  .command("models")
  .description("List models installed in Ollama")
  .action(async () => {
    const { client } = await buildClient(program.opts<GlobalOptions>());
    await runModelsCommand(client);
  });

program
  .command("ask <prompt...>")
  .description("Ask a question about the current repository and stream a grounded answer")
  .option("-m, --model <name>", "model to use (overrides the configured default)")
  .action(async (promptParts: string[], cmdOpts: { model?: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const { client, config } = await buildClient(globalOpts);
    await runAskCommand(client, config, {
      prompt: promptParts.join(" "),
      modelOverride: cmdOpts.model,
      repoOverride: globalOpts.repo
    });
  });

program
  .command("plan <task...>")
  .description("Create a structured implementation plan for a task, without changing any files")
  .option("-m, --model <name>", "model to use (overrides the configured default)")
  .option("-o, --out <path>", "also write the plan Markdown to this path")
  .action(async (taskParts: string[], cmdOpts: { model?: string; out?: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const { client, config } = await buildClient(globalOpts);
    await runPlanCommand(client, config, {
      task: taskParts.join(" "),
      modelOverride: cmdOpts.model,
      repoOverride: globalOpts.repo,
      outPath: cmdOpts.out
    });
  });

program
  .command("patch <task...>")
  .description("Propose targeted patches for a task, review real diffs, and approve/reject each - never applies them")
  .option("-m, --model <name>", "model to use (overrides the configured default)")
  .action(async (taskParts: string[], cmdOpts: { model?: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const { client, config } = await buildClient(globalOpts);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      await runPatchCommand(
        client,
        config,
        { task: taskParts.join(" "), modelOverride: cmdOpts.model, repoOverride: globalOpts.repo },
        (question) => rl.question(question)
      );
    } finally {
      rl.close();
    }
  });

program
  .command("apply <patchFile>")
  .description("Apply an approved patch proposal file inside an isolated Git worktree (never your working directory)")
  .option("--allow-dirty", "proceed even if the repository has uncommitted changes", false)
  .option("--max-files <n>", "override the changed-file limit for this run")
  .action(async (patchFile: string, cmdOpts: { allowDirty: boolean; maxFiles?: string }) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      await runApplyCommand(
        {
          patchFilePath: patchFile,
          allowDirty: cmdOpts.allowDirty,
          maxChangedFiles: cmdOpts.maxFiles ? Number(cmdOpts.maxFiles) : undefined
        },
        (question) => rl.question(question)
      );
    } finally {
      rl.close();
    }
  });

program
  .command("discard <sessionId>")
  .description("Roll back an apply session: removes its isolated worktree and deletes its branch")
  .action(async (sessionId: string) => {
    await runDiscardCommand(Number(sessionId));
  });

program
  .command("sessions")
  .description("List open apply sessions for the current repository")
  .action(async () => {
    await runSessionsCommand(program.opts<GlobalOptions>().repo);
  });

program
  .command("repair <sessionId>")
  .description("Run a check inside an apply session's worktree and, if it fails, attempt bounded automatic repair")
  .option("--check <kind>", "which check to run: test, lint, typecheck, or build", "test")
  .option("-m, --model <name>", "model to use (overrides the configured default)")
  .option("--max-attempts <n>", "maximum repair attempts (capped at 5)", "3")
  .action(async (sessionId: string, cmdOpts: { check: string; model?: string; maxAttempts: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const { client, config } = await buildClient(globalOpts);
    const kind = cmdOpts.check as "test" | "lint" | "typecheck" | "build";
    if (!["test", "lint", "typecheck", "build"].includes(kind)) {
      throw new Error(`--check must be one of test, lint, typecheck, build - got "${cmdOpts.check}"`);
    }
    await withApprovalAndCancellation((prompt, signal) =>
      runRepairCommand(
        client,
        config,
        {
          sessionId: Number(sessionId),
          verificationKind: kind,
          modelOverride: cmdOpts.model,
          maxAttempts: Number(cmdOpts.maxAttempts)
        },
        prompt,
        signal
      )
    );
  });

const memoryCommand = program.command("memory").description("Manage persistent project memory (user-approved facts injected into ask/plan/patch/repair)");

memoryCommand
  .command("add <text...>")
  .description("Save a memory record directly (after confirmation)")
  .requiredOption("--category <category>", `one of: ${MEMORY_CATEGORIES.join(", ")}`)
  .option("--confidence <level>", "high, medium, or low")
  .option("--related-files <files>", "comma-separated list of related file paths")
  .action(async (textParts: string[], cmdOpts: { category: string; confidence?: string; relatedFiles?: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      await runMemoryAddCommand(
        {
          repoOverride: globalOpts.repo,
          text: textParts.join(" "),
          category: parseMemoryCategory(cmdOpts.category),
          confidence: parseMemoryConfidence(cmdOpts.confidence),
          relatedFiles: parseRelatedFiles(cmdOpts.relatedFiles)
        },
        (question) => rl.question(question)
      );
    } finally {
      rl.close();
    }
  });

memoryCommand
  .command("suggest <note...>")
  .description("Ask the model to classify a freeform note into a memory record (after confirmation)")
  .option("-m, --model <name>", "model to use (overrides the configured default)")
  .action(async (noteParts: string[], cmdOpts: { model?: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const { client, config } = await buildClient(globalOpts);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      await runMemorySuggestCommand(
        client,
        config,
        { repoOverride: globalOpts.repo, note: noteParts.join(" "), modelOverride: cmdOpts.model },
        (question) => rl.question(question)
      );
    } finally {
      rl.close();
    }
  });

memoryCommand
  .command("list")
  .description("List memory records for the current repository")
  .option("--category <category>", `filter to one of: ${MEMORY_CATEGORIES.join(", ")}`)
  .option("--include-inactive", "also show forgotten (inactive) records", false)
  .action(async (cmdOpts: { category?: string; includeInactive: boolean }) => {
    const globalOpts = program.opts<GlobalOptions>();
    await runMemoryListCommand({
      repoOverride: globalOpts.repo,
      category: cmdOpts.category ? parseMemoryCategory(cmdOpts.category) : undefined,
      includeInactive: cmdOpts.includeInactive
    });
  });

memoryCommand
  .command("show <id>")
  .description("Show full detail for one memory record")
  .action(async (id: string) => {
    await runMemoryShowCommand(Number(id));
  });

memoryCommand
  .command("edit <id>")
  .description("Edit a memory record's text, category, confidence, or related files")
  .option("--text <text>", "new text (quote it if it contains spaces)")
  .option("--category <category>", `new category, one of: ${MEMORY_CATEGORIES.join(", ")}`)
  .option("--confidence <level>", "new confidence: high, medium, or low")
  .option("--related-files <files>", "new comma-separated list of related file paths (replaces the existing list)")
  .action(
    async (
      id: string,
      cmdOpts: { text?: string; category?: string; confidence?: string; relatedFiles?: string }
    ) => {
      await runMemoryEditCommand({
        id: Number(id),
        text: cmdOpts.text,
        category: cmdOpts.category ? parseMemoryCategory(cmdOpts.category) : undefined,
        confidence: parseMemoryConfidence(cmdOpts.confidence),
        relatedFiles: parseRelatedFiles(cmdOpts.relatedFiles)
      });
    }
  );

memoryCommand
  .command("forget <id>")
  .description("Mark a memory record inactive (reversible - stops it from being injected into prompts)")
  .action(async (id: string) => {
    await runMemoryForgetCommand(Number(id));
  });

memoryCommand
  .command("reactivate <id>")
  .description("Mark a previously forgotten memory record active again")
  .action(async (id: string) => {
    await runMemoryReactivateCommand(Number(id));
  });

memoryCommand
  .command("delete <id>")
  .description("Permanently delete a memory record (after confirmation) - cannot be undone")
  .action(async (id: string) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      await runMemoryDeleteCommand(Number(id), (question) => rl.question(question));
    } finally {
      rl.close();
    }
  });

memoryCommand
  .command("export <file>")
  .description("Export this repository's memory records as JSON or Markdown")
  .requiredOption("--format <format>", "json or markdown")
  .option("--category <category>", `filter to one of: ${MEMORY_CATEGORIES.join(", ")}`)
  .option("--include-inactive", "also export forgotten (inactive) records", false)
  .action(async (file: string, cmdOpts: { format: string; category?: string; includeInactive: boolean }) => {
    const globalOpts = program.opts<GlobalOptions>();
    await runMemoryExportCommand({
      repoOverride: globalOpts.repo,
      outPath: file,
      format: parseMemoryFormat(cmdOpts.format),
      category: cmdOpts.category ? parseMemoryCategory(cmdOpts.category) : undefined,
      includeInactive: cmdOpts.includeInactive
    });
  });

memoryCommand
  .command("import <file>")
  .description("Import memory records from a JSON or Markdown file (after confirmation)")
  .requiredOption("--format <format>", "json or markdown")
  .action(async (file: string, cmdOpts: { format: string }) => {
    const globalOpts = program.opts<GlobalOptions>();
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      await runMemoryImportCommand(
        { repoOverride: globalOpts.repo, inPath: file, format: parseMemoryFormat(cmdOpts.format) },
        (question) => rl.question(question)
      );
    } finally {
      rl.close();
    }
  });

function registerVerificationCommand(name: string, description: string, kind: "typecheck" | "lint" | "build" | "test"): void {
  program
    .command(name)
    .description(description)
    .action(async () => {
      const globalOpts = program.opts<GlobalOptions>();
      const config = await buildConfig(globalOpts);
      await withApprovalAndCancellation((prompt, signal) =>
        runVerificationCliCommand(config, { kind, repoOverride: globalOpts.repo }, prompt, signal)
      );
    });
}

registerVerificationCommand("test", 'Run the project\'s test script (npm run test) after confirmation', "test");
registerVerificationCommand("lint", 'Run the project\'s lint script (npm run lint) after confirmation', "lint");
registerVerificationCommand(
  "typecheck",
  'Run the project\'s typecheck script (npm run typecheck / type-check) after confirmation',
  "typecheck"
);
registerVerificationCommand("build", 'Run the project\'s build script (npm run build) after confirmation', "build");

program
  .command("git-status")
  .description("Run `git status` in the current repository")
  .action(async () => {
    const globalOpts = program.opts<GlobalOptions>();
    const config = await buildConfig(globalOpts);
    await runGitStatusCommand(config, globalOpts.repo);
  });

program
  .command("git-diff")
  .description("Run `git diff` in the current repository")
  .action(async () => {
    const globalOpts = program.opts<GlobalOptions>();
    const config = await buildConfig(globalOpts);
    await runGitDiffCommand(config, globalOpts.repo);
  });

function reportFatalError(err: unknown): void {
  if (err instanceof ConfigValidationError) {
    console.error(`Configuration error: ${err.message}`);
    return;
  }
  if (err instanceof RepositoryNotFoundError || err instanceof NotAGitRepositoryError) {
    console.error(`Repository error: ${err.message}`);
    return;
  }
  if (err instanceof PlanGenerationError) {
    console.error(`Planning error: ${err.message}`);
    return;
  }
  if (err instanceof PatchProposalGenerationError) {
    console.error(`Patch proposal error: ${err.message}`);
    return;
  }
  if (
    err instanceof WorkingTreeDirtyError ||
    err instanceof TooManyChangedFilesError ||
    err instanceof ApplySessionNotFoundError ||
    err instanceof InvalidPatchProposalFileError
  ) {
    console.error(`Apply error: ${err.message}`);
    return;
  }
  if (err instanceof NoScriptConfiguredError || err instanceof NpmNotFoundError || err instanceof CommandCancelledError) {
    console.error(`Command error: ${err.message}`);
    return;
  }
  if (err instanceof RepairSessionDiscardedError) {
    console.error(`Repair error: ${err.message}`);
    return;
  }
  if (err instanceof MemoryNotFoundError || err instanceof MemoryImportError || err instanceof MemoryProposalGenerationError) {
    console.error(`Memory error: ${err.message}`);
    return;
  }
  if (err instanceof Error) {
    console.error(`Error: ${err.message}`);
    return;
  }
  console.error("An unknown error occurred:", err);
}

program.parseAsync(process.argv).catch((err: unknown) => {
  reportFatalError(err);
  process.exitCode = 1;
});
