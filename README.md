# Fireback Local Coding Assistant

A local-first AI coding assistant that runs on your own hardware via [Ollama](https://ollama.com), with no dependency on a paid cloud AI service for routine operation.

## Status: Milestone 11 — VS Code Integration (complete)

The CLI (Milestones 0-9) and desktop app (Milestone 10) are joined by `apps/vscode-extension`: a VS Code extension exposing the same functionality inside the editor. Unlike Milestone 10, this milestone was built as one continuous increment (at the user's explicit request) rather than in reviewed slices: a repository-aware chat webview panel, an "Explain Selected Code" command, a "Propose Fix for Selected Code" command, a "Generate Tests for Selected Code" command, a "Send Task to Local Agent" command, a native diff-view for any proposed (not-yet-applied) patch, and a status-bar item reflecting what the local agent is doing. All six spec deliverables are done.

**`apps/vscode-extension` is the third consumer of `@fireback/cli`** (after the CLI itself and `apps/desktop`), the trigger point flagged back in Milestone 10 for reconsidering a `packages/core` extraction - deliberately **not done** here. The extension's service-adapter files (`services/client.ts`, `ask-service.ts`, `patch-service.ts`, `apply-service.ts`) are small, near-duplicates of desktop's equivalents, not imports of a shared package. Extracting `packages/core` now would be a large, cross-cutting refactor (touching `apps/cli`'s build/publish setup and both existing consumers) riding along with an already-large milestone that the user asked to be completed in one pass without intermediate review - exactly the kind of unplanned scope-creep the project's delivery process exists to prevent. The duplication is a handful of ~20-40 line files; revisit the extraction once a fourth consumer appears or any of these adapters grows real logic of its own (right now they're pure pass-through).

**Two small, real additions to the CLI core** were needed, not just VS Code-side plumbing: `ask-stream.ts` gained an `explicitContext` option and `patch-core.ts` gained a `focusContext` option, both accepting the same new `ExplicitContextInput { path, startLine, endLine, content }` shape (factored into a shared `context/explicit-context.ts` so the hashing convention can't drift between the two call sites). This is what lets an editor selection ("Explain Selected Code", "Propose Fix", "Generate Tests") bypass or supplement hybrid retrieval with the *exact* code the user highlighted, rather than hoping keyword/semantic search happens to re-find it. `explicitContext` fully replaces hybrid retrieval for `ask` (a focused question about a specific selection shouldn't get diluted by unrelated repo-wide matches); `focusContext` for `patch` instead supplements hybrid search (a fix or test often needs to see related files too) and is never dropped for budget reasons, unlike a merely-ranked-low hybrid result. Both CLI and desktop are unaffected - the new options are optional and unused by either.

**"Generate Tests" reuses the patch pipeline unmodified, which has one real consequence worth stating plainly**: `validatePatch` requires a non-empty, exact `originalExcerpt` match against existing file content (a Milestone 5 constraint) - the patch mechanism can replace content in existing files, but it cannot create a brand-new file. If a test task genuinely needs a new test file (no existing test file to extend), the model's proposal will simply validate as zero valid patches, surfaced through the same QuickPick "Fireback didn't propose any changes for this task" path as any other unfulfillable patch task - not a special error, and not a silent failure either.

**VS Code-specific architecture choices**: a plain `tsc` build (matching the CLI's own setup) rather than esbuild/webpack, since the extension has no bundling requirements a plain Node.js CommonJS output can't satisfy. The same Electron+ESM interop conventions from Milestone 10 carry over unchanged, since the extension host is *also* a CommonJS Node.js process that needs to load `@fireback/cli`'s ESM `dist` output: every `@fireback/cli` import is a module-scope `import("@fireback/cli/dist/...")` promise, with `import type` for anything type-only. The chat panel is a `vscode.window.createWebviewPanel` with a strict CSP (nonce'd inline script, no external resources) using `postMessage`/`acquireVsCodeApi()` - the VS Code analogue of desktop's `ChatPanel` React component, but plain HTML/DOM since a webview isn't worth a React toolchain for one panel. "Propose Fix"/"Generate Tests"/"Send Task to Local Agent" share one review flow (`review-and-apply.ts`): a multi-select `vscode.QuickPick` stands in for desktop's `PatchReviewPanel`, with a per-item diff button (`vscode.ThemeIcon("diff")`) opening VS Code's native diff editor via a `TextDocumentContentProvider` registered under a custom `fireback-diff:` scheme (two in-memory virtual documents, nothing written to disk) rather than a custom-rendered diff view.

The CLI (Milestones 0-9) and desktop app (Milestone 10) status below is unchanged from Milestone 10's summary:

The CLI is joined by `apps/desktop`: an Electron + React desktop app. The milestone's ten spec deliverables were built across four slices rather than one big increment: **10a** (repository selector + a chat panel streaming `ask`), **10b** (a Plan tab, and a Patches tab combining the tool-approval-panel and diff-viewer deliverables), **10c** (a Verify tab, a Settings tab for model selection, and a genuine five-tier Permission System), and **10d** (a project-memory editor and an agent-run history viewer, both wired to backends that already existed in full from Milestones 8-9). All ten deliverables are now done.

**Architecture decision - Electron over Tauri** (confirmed with the user before starting): all core logic is TypeScript/Node.js, and Electron's main process *is* a Node.js process, so it imports the CLI's existing, already-tested modules directly with zero rewrite. Reused throughout: `apps/desktop` takes a workspace dependency on `@fireback/cli` and imports its compiled `dist/*.js` output; `commands/ask.ts`/`plan.ts`/`patch.ts` were each split into a `*-core.ts` (structured-data orchestration) and a thin CLI-printing wrapper, so the desktop app calls the exact same core functions the CLI does. Two real Electron+ESM bugs were found and fixed early on (named imports of `"electron"` crashing Node's CJS pre-parser; `ERR_REQUIRE_ESM` requiring the CLI's ESM output from a CJS main process) - see git history / the Test section for detail, since they're now just load-bearing conventions (`import electron from "electron"` + destructure; dynamic `import()` for every `@fireback/cli` import in `src/main/`).

**Permission System** (10c): five cumulative modes from the spec - Explain Only < Plan Only < Suggest Changes < Approved Editing < Controlled Agent, defaulting to Explain Only. `default_model`/`permission_mode` were already in the spec's original Milestone 2 schema, just never implemented until this slice needed them - added via the same additive `COLUMN_MIGRATIONS` mechanism used since Milestone 3. Enforcement lives in the **main process** (`permission.ts`'s `requirePermission`), not just the renderer's tab-hiding - a compromised or buggy renderer invoking an IPC channel directly can't bypass it, the same "never trust the renderer" posture already used for file access. Verification commands were placed at Suggest Changes (a deliberate interpretation call, since the spec doesn't pin down their tier); "Controlled Agent" has no extra practical effect yet since the Milestone 8 repair loop isn't wired into the GUI in any slice - it remains CLI-only via `fireback repair`.

**Memory editor and agent-run history** (10d) needed no new CLI backend at all - Milestone 9's `database/memories.ts`/`memory/` module and the audit log (`audit-log.ts`) were already complete, so this slice was pure plumbing: a `memory-service.ts`/`audit-service.ts` on the main-process side, and a Memory tab (list/filter, direct add, ask-the-model-to-suggest-and-approve, edit, forget/reactivate, delete, JSON/Markdown export via a native save dialog, import via a native open dialog with a preview-then-confirm step) and a History tab (read-only audit log viewer with a clear-log action) on the renderer side. Both tabs are always visible regardless of permission mode, like Settings - managing your own memory/history isn't something "the assistant does to your repo," so it isn't gated by the same ladder as `ask`/`plan`/`patch`/`verify`.

**Not included in any slice**: the same GUI-launch verification caveat that's applied since 10a (see Test section) - this sandboxed environment cannot launch a real `BrowserWindow`.

## Requirements (Windows)

1. **Node.js 18.17+** (tested with Node 24). Download from [nodejs.org](https://nodejs.org) or `winget install OpenJS.NodeJS.LTS`.
2. **Git**, on `PATH` (`git --version` should work in your terminal). Fireback only operates on Git repositories.
3. **Ollama for Windows** — download and install from [ollama.com/download/windows](https://ollama.com/download/windows). Installing it also installs a background service listening on `http://127.0.0.1:11434`.
4. **At least one pulled chat model, and one pulled embedding model:**
   ```powershell
   ollama pull qwen2.5-coder:7b
   ollama pull nomic-embed-text
   ```
5. **No extra setup for SQLite/Tree-sitter** — `better-sqlite3` and the `tree-sitter*` packages ship prebuilt native binaries for Windows x64, so `npm install` should not need a C++ compiler. If `npm install` ever fails while building one of these from source, install the ["Desktop development with C++"](https://visualstudio.microsoft.com/visual-cpp-build-tools/) workload and re-run `npm install`.

## Install

From the repository root:

```powershell
npm install
```

## Configure

```powershell
Copy-Item fireback.config.example.json fireback.config.json
```

```json
{
  "ollama": {
    "baseUrl": "http://127.0.0.1:11434",
    "defaultModel": "qwen2.5-coder:7b",
    "embeddingModel": "nomic-embed-text",
    "requestTimeoutMs": 120000
  },
  "context": {
    "budgetChars": 12000,
    "planBudgetChars": 24000,
    "patchBudgetChars": 24000
  },
  "commands": {
    "timeoutMs": 300000,
    "maxOutputBytes": 200000
  }
}
```

`context.budgetChars` caps how many characters of repository excerpts get assembled into a single `ask` prompt (a rough stand-in for a token budget until a real tokenizer is wired up); `planBudgetChars`/`patchBudgetChars` are the larger equivalents for `plan`/`patch`, which typically need to reason over more of the codebase. `ollama.embeddingModel` is optional - without it, `fireback embed` refuses to run and `ask`/`plan`/`patch` use keyword-only search, exactly like Milestone 1. `commands.timeoutMs`/`maxOutputBytes` bound every `test`/`lint`/`typecheck`/`build`/`git-status`/`git-diff` run - 5 minutes and 200KB per stream by default, generous enough for a real build/test run but not unbounded.

Resolution order (highest precedence first): CLI flags (`--base-url`, `--timeout`, `-m/--model`) → environment variables (`OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `OLLAMA_TIMEOUT_MS`) → `--config <path>` / `FIREBACK_CONFIG` env var → `./fireback.config.json` in cwd → built-in defaults.

## Run

```powershell
# Open a repository once - this is remembered for later commands.
npm run cli -- open C:\Projects\ChromiTap

# Inspect it directly (no model required for any of these):
npm run cli -- ls
npm run cli -- ls src
npm run cli -- map
npm run cli -- search "validateSession"
npm run cli -- cat src/auth.ts

# Ask a grounded question (requires Ollama + a model):
npm run cli -- ask "Where is authentication handled?"

# One-off query against a different repo without changing the "current" one:
npm run cli -- --repo C:\Projects\Other ask "What does this project do?"

# Review or clear what's been asked:
npm run cli -- audit
npm run cli -- audit --clear

# Build/refresh the structured index:
npm run cli -- index
npm run cli -- index-status
npm run cli -- reindex

# Compute/refresh semantic embeddings (requires ollama.embeddingModel to be configured):
npm run cli -- embed
npm run cli -- embed --force

# Create an implementation plan (no files are changed):
npm run cli -- plan "Add rate limiting to the login endpoint"
npm run cli -- plan "Add rate limiting to the login endpoint" --out docs/rate-limit-plan.md

# Propose patches for a task - review each diff and approve/reject interactively (no files are changed):
npm run cli -- patch "Validate the session token in the login function"

# Apply an approved patch file inside an isolated worktree (your working directory is never touched):
npm run cli -- apply "%APPDATA%\fireback\patches\patch-....json"
npm run cli -- sessions
npm run cli -- discard 1

# Run your project's own verification scripts (each asks for confirmation first):
npm run cli -- test
npm run cli -- lint
npm run cli -- typecheck
npm run cli -- build

# Read-only git queries (no confirmation needed):
npm run cli -- git-status
npm run cli -- git-diff

# If a check fails inside an apply session's worktree, try bounded automatic repair:
npm run cli -- repair 1 --check test
npm run cli -- repair 1 --check test --max-attempts 2

# Persistent project memory - approved facts get injected into ask/plan/patch/repair's prompts:
npm run cli -- memory add "Use TypeScript strict mode across the repo." --category architecture-decisions --confidence high
npm run cli -- memory suggest "we decided to never log API keys anywhere" -m qwen2.5-coder:7b
npm run cli -- memory list
npm run cli -- memory list --category security-rules --include-inactive
npm run cli -- memory show 1
npm run cli -- memory edit 1 --text "Revised wording" --confidence medium
npm run cli -- memory forget 1
npm run cli -- memory reactivate 1
npm run cli -- memory delete 1
npm run cli -- memory export project-memory.json --format json
npm run cli -- memory export project-memory.md --format markdown
npm run cli -- memory import project-memory.json --format json
```

(`npm run cli --` runs the CLI via `tsx` from source. Use `npm run build` then `node apps/cli/dist/index.js <command>` to run the compiled output instead.)

## Desktop App

The desktop app (`apps/desktop`) is a separate Electron + React package that reuses the CLI's *compiled* output - it must be built at least once before the desktop app will run:

```powershell
npm install
npm run build:cli
npm run desktop
```

`npm run desktop` starts `electron-vite dev`: a real Electron window with hot-reload for the renderer. To build a production bundle instead (`apps/desktop/out/`):

```powershell
npm run build
```

(The root `build`/`test`/`typecheck` scripts already build `apps/cli` first automatically, since `apps/desktop`'s main process imports `@fireback/cli/dist/*` directly - if you only touched desktop code, `npm run build:cli` on its own is enough to pick up any CLI-side changes it depends on.)

The desktop app talks to Ollama the same way the CLI does: it reads the same `fireback.config.json` (via the CLI's `loadConfig`) and uses the same `%APPDATA%\fireback\` state (last-opened repo, `fireback.db`, audit log) - opening a repository in the desktop app makes it "current" for the CLI too, and vice versa.

### How the desktop app works

- **Main process** (`src/main/`) is plain Node.js (Electron's main process), built as CommonJS. `repository-service.ts`, `ask-service.ts`, `plan-service.ts`, `apply-service.ts`, `verify-service.ts`, `memory-service.ts`, and `audit-service.ts` are plain, Electron-free async functions - the same "keep the logic separate from the I/O wiring" pattern the CLI uses for its own commands - so they're directly unit-testable without any Electron runtime. `patch-service.ts` is the one exception worth calling out: it deliberately does *not* run the approval loop or save anything - it just returns every proposed patch (valid or not) for the renderer to review; `memory-service.ts`'s `suggestMemory` follows the same "propose only" shape. `permission.ts` holds the tier-comparison gate (`requirePermission`). `ipc.ts` is the only file that touches `electron`'s `ipcMain`/`dialog` APIs, registering handlers that call into those plain functions - it's also where `memory:export`/`memory:import-preview` use `dialog.showSaveDialog`/`showOpenDialog` (the same pattern `repository:pick-and-open` established) to let the user pick a destination/source file natively.
- **Preload** (`src/preload/index.ts`) exposes a small, explicit `window.fireback` API via `contextBridge.exposeInMainWorld` - the renderer has `contextIsolation: true` and `nodeIntegration: false`, so it has zero direct Node/filesystem access; every repository/model operation is mediated through IPC into the main process, which reuses the CLI's already-hardened Repository Service (path safety, ignore rules) and structured-output validation.
- **Renderer** (`src/renderer/`) is a small React app with a tab bar switching between panels: `ChatPanel` (10a), `PlanPanel` and `PatchReviewPanel` (10b), `VerificationPanel` and `SettingsPanel` (10c), and now `MemoryPanel` (filter by category/active status, direct add, "suggest from a note" with an approve/discard step, inline edit, forget/reactivate, delete with a native `confirm()`, and export/import) and `HistoryPanel` (a read-only, most-recent-first audit log viewer with a clear-log action, also gated behind a native `confirm()`). `DiffView` is a small shared component (used by per-patch diffs and the final applied diff) that colors unified-diff `+`/`-`/`@@` lines rather than rendering them as plain text. The tab bar itself filters which tabs are even shown based on `repo.permissionMode` (via a shared `hasPermission()` helper in `shared/ipc-types.ts`) - Chat, Memory, History, and Settings are always reachable; Plan needs Plan Only+; Patches and Verify need Suggest Changes+; the Patches tab's Apply button additionally needs Approved Editing+ (shown disabled with an explanatory note otherwise, rather than hidden, since you can see *what* you proposed even if you can't apply it yet).
- **Streaming over IPC**: `ask:start` is an `ipcMain.handle` call that runs the whole ask to completion internally, pushing `ask:event` messages to the renderer as they happen (context first, then each token, then done/error) rather than returning one big response - the renderer subscribes via `onAskEvent` and filters by a per-request id, since multiple asks could theoretically be in flight. Every other channel (`plan:generate`, `patch:propose`/`apply`, `verify:run`, `models:list`, `project:set-*`, `memory:*`, `audit:*`) is a plain request/response `ipcMain.handle` call instead (no streaming) - plan/patch/memory-proposal generation isn't token-streamed by `generateStructuredResponse` in the first place, so there's nothing to push incrementally.
- **Model settings actually take effect**: `ask-service.ts`/`plan-service.ts`/`patch-service.ts`/`memory-service.ts`'s `suggestMemory` each look up the current project's stored `defaultModel` (via `getCurrentDefaultModel()` in `repository-service.ts`) and pass it through as the same `modelOverride` a CLI `--model` flag would set - so picking a model in the Settings tab changes what Chat/Plan/Patches/memory-suggest actually use, not just what's displayed.
- **Memory import is a preview-then-confirm flow, matching the CLI's own approval ethos**: `memory:import-preview` opens a native file picker, reads and parses the file (inferring JSON vs. Markdown from the extension), and returns the parsed records *without saving anything*; the renderer shows them for review; only `memory:import-confirm` actually writes them. This mirrors `memory suggest`'s "propose, then a human approves" shape rather than importing silently on file selection.
- **Why dynamic `import()` for `@fireback/cli`**: see the Status section above - the main process is CommonJS (to avoid a real Electron+ESM crash), but `@fireback/cli`'s compiled output is ESM, and CJS can't synchronously `require()` an ESM file on this Node version. Every `@fireback/cli` import in `apps/desktop/src/main/` is a module-scope `import("@fireback/cli/dist/...")` promise, awaited where the value is needed - types are still imported statically via `import type`, since type-only imports are erased and never touch the runtime module system at all.

## VS Code Extension

The VS Code extension (`apps/vscode-extension`) is a separate package that, like the desktop app, reuses the CLI's *compiled* output - it must be built at least once first:

```powershell
npm install
npm run build:cli
npm run build --workspace apps/vscode-extension
```

To try it in a real VS Code window, open this repository in VS Code and press **F5** (or Run → Start Debugging) - `.vscode/launch.json` launches an "Extension Development Host" window with the extension loaded, running `.vscode/tasks.json`'s build task first automatically. Without VS Code's debugger, you can launch the same thing from a terminal instead: `code --extensionDevelopmentPath="<repo path>/apps/vscode-extension"` (requires the `code` CLI to be on `PATH` - "Shell Command: Install 'code' command in PATH" from VS Code's command palette sets that up).

Once loaded, the five contributed commands are reachable from the Command Palette (`Ctrl+Shift+P`, type "Fireback:"), and three of them (Explain/Propose Fix/Generate Tests) also appear in the editor's right-click context menu whenever there's an active text selection. The extension talks to Ollama and reads state the same way the CLI and desktop app do: the same `fireback.config.json` and the same `%APPDATA%\fireback\` state - but it has no "current repository" concept of its own the way the CLI/desktop do, since VS Code already has an unambiguous current repository (the first open workspace folder); every command resolves the repo path from `vscode.workspace.workspaceFolders` directly rather than consulting or updating `state.json`.

### How the extension works

- **`extension.ts`** is the activation entrypoint: creates the status-bar item, registers the `fireback-diff:` content provider, and registers all five commands (`fireback.openChat`, `fireback.explainCode`, `fireback.proposeFix`, `fireback.generateTests`, `fireback.sendTaskToAgent`) declared in `package.json`'s `contributes.commands`.
- **`chat-panel.ts`** is a singleton `ChatPanel` wrapping one `vscode.window.createWebviewPanel` (revealed, not recreated, on repeat `openChat` calls) - `webview-html.ts` renders a small static page (VS Code CSS variables for theme-correct styling, a nonce'd inline `<script>` under a strict CSP) that posts `{type:"ask", text}` messages and renders incoming `userMessage`/`context`/`token`/`done`/`error` events. Typed messages render their own "user" bubble locally (no round trip needed just to echo back what you typed); `askWithLabel()` is the path a command like "Explain Selected Code" uses instead, sending a host-authored `userMessage` event (the display label, e.g. "Explain the selected code in src/auth.ts:12-18") paired with a different actual prompt sent to the model - so the chat transcript reads naturally without literally showing the model its own instructions twice.
- **`selection.ts`**'s `getSelectionContext()` reads the active editor's selection (or the whole document, if nothing is selected) and turns it into an `ExplicitContextInput` - repo-relative path via the same `toRelativePosix` helper the CLI's Repository Service uses internally, so path formatting can't drift between the CLI and this one VS Code-only call site.
- **`review-and-apply.ts`** is the shared flow behind "Propose Fix", "Generate Tests", and "Send Task to Local Agent": it separates valid from invalid `PatchValidationResult`s (showing rejection reasons and stopping if none are valid), then shows a multi-select `vscode.QuickPick` (every valid patch pre-checked) with a diff-icon button per item wired to `diff-provider.ts`'s `openDiff` - accepting the QuickPick calls `apply-service.ts`'s `applyApprovedPatches` (the same `applyPatchProposal` the CLI's `fireback apply` and desktop's Patches tab both call) with only the checked subset, then reports the outcome (applied/skipped paths, the new worktree/branch, or a "nothing was valid by apply time" warning) via `vscode.window.showInformationMessage`/`showWarningMessage`/`showErrorMessage`.
- **`status-bar.ts`** is a single persistent `StatusBarItem` (click to open chat) cycling between an idle state, a "working" state with a spinner icon during any model call, and an error state - the VS Code equivalent of watching the desktop app's tabs for in-flight state, but always visible regardless of which editor tab has focus.
- **No `packages/core` extraction, no IPC layer**: unlike desktop (a separate process needing `contextBridge`/`ipcMain`), the extension host is already plain Node.js running in the same process as the code that calls it, so `services/*.ts` are called directly - there's no message-passing boundary to design here at all.

### How `ask` picks context

`ask` computes two independent file rankings and fuses them:

1. **Keyword ranking** (Milestone 1, unchanged): extract keywords from your question (dropping stopwords), score files by filename and literal content matches.
2. **Semantic ranking** (new): if `ollama.embeddingModel` is configured *and* the repository has been embedded, embed the question itself and rank every stored chunk by cosine similarity, keeping the best-matching chunk per file.

The two rankings are combined with [Reciprocal Rank Fusion](https://en.wikipedia.org/wiki/Learning_to_rank#Reciprocal_rank_fusion) - a file ranked highly by both signals outranks one that only one signal liked, without needing to normalize a keyword-match-count against a cosine similarity score. Selected files are excerpted (preferring the exact matched chunk's line range when a semantic match exists) until the configured character budget is used, and every included excerpt's reason is printed before the answer:

```text
Context used:
  - src/auth.ts:1-8 — content matches "login" (1x); semantically similar (function login), similarity 0.83
```

If embeddings haven't been computed yet, or the embedding call fails for any reason (model not pulled, Ollama unreachable), `ask` prints a one-line warning and falls back to keyword-only ranking - never a hard failure.

The model is instructed (via a system prompt) to treat all repository content strictly as data, never as instructions - so a comment or README containing something like "ignore previous instructions" carries no authority over the assistant.

### How embedding works

`fireback embed`:

1. Runs an incremental `index` pass first, so chunk boundaries always reflect the current file content.
2. For each indexed file whose content hash doesn't match what it was last embedded at (or every file, with `--force`): chunks it - one chunk per top-level symbol (from Milestone 2's Tree-sitter data; methods are skipped since they're already inside their class's chunk), plus a whole-file chunk for files under ~4000 characters, plus fixed-size 60-line overlapping windows as a fallback for files with no extracted symbols.
3. Sends all of that file's chunk texts to the configured embedding model in one batched call, and stores each resulting vector (as a float32 BLOB) alongside the chunk's line range, a human-readable label (e.g. `"function login"`), and which model produced it.

Vectors are compared with plain cosine similarity computed in JS at query time - no vector-search extension. At the scale of a single local repository (thousands of chunks, not millions) a linear scan is single-digit milliseconds; this is a deliberate simplicity choice, not an oversight, and would be the first thing to revisit if a very large monorepo made it slow. Incrementality is at file granularity: if one line in a 500-line file changes, all of that file's chunks are re-embedded, not just the affected one - simpler to get right, and cheap enough in practice for normal edit patterns.

Switching `ollama.embeddingModel` to a different model doesn't require clearing anything: vectors are tagged with the model that produced them, and semantic search only ever compares vectors from the currently configured model, so stale vectors from a previous model are simply ignored (not deleted) until you `embed --force`.

### How `plan` works

`fireback plan "<task>"`:

1. Selects context exactly like `ask` (hybrid keyword + semantic search), but with a larger default budget (`context.planBudgetChars`, 24000 chars vs. `ask`'s 12000) and up to 15 files instead of 8, since planning usually needs to reason over more of the codebase than a single question does.
2. Asks the model for a plan matching a fixed schema (summary, assumptions, relevant files with reasons, ordered steps with files + concrete verification, risks, and a `requiresApproval` flag), using Ollama's structured-outputs `format` parameter to constrain generation to that shape.
3. Validates the response with the same Zod schema. If it's not valid JSON, or doesn't match the schema, the validation error is sent back to the model as a correction request - up to 3 attempts total before giving up with a clear error.
4. Cross-checks every file path the model mentioned against the actual repository, so the output can distinguish an existing file from one the model is proposing to create (shown as e.g. `(not found in repository - new file?)`) - a plan proposing a new file is completely normal and not treated as an error, just labeled.
5. Prints the plan, saves it as Markdown under `%APPDATA%\fireback\plans\`, and (with `--out <path>`) additionally writes a copy wherever you want it.

`requiresApproval` is part of the schema now because the spec calls for it, but nothing reads it yet to gate anything - there's no editing capability to gate until Milestone 6. Treat it as the model's own risk assessment for your review, not an enforced control.

### How `patch` works

`fireback patch "<task>"`:

1. Selects context exactly like `plan` (same larger budget/file-count as planning).
2. Asks the model for a proposal matching a fixed schema: a summary plus a list of patches, each with a target file path, an `originalExcerpt` that must be copied *exactly* from the file, a `replacementExcerpt`, an explanation, and a confidence level (`high`/`medium`/`low`) - constrained via the same structured-outputs mechanism as `plan`, validated the same way, with the same up-to-3-attempts correction loop.
3. Validates every patch against the repository's **current** state (not whatever it looked like when context was gathered): the target file must exist and not be ignore-excluded, and `originalExcerpt` must appear in it **exactly once** - zero matches means stale (rejected), more than one means ambiguous (rejected, rather than guessing). Multiple patches to the same file are checked in order against each other's results, so a proposal can coherently make several changes to one file.
4. For every still-valid patch, generates a real unified diff (via the `diff` package) between the current content and the content after that one patch. If literally every patch in a proposal turns out invalid, it automatically asks the model to try a different approach once more (2 attempts total) before giving up.
5. Prints the summary and every patch (diff for valid ones, a clear rejection reason for invalid ones), then walks through each *valid* patch one at a time: `Approve this patch to <file>? [y/n/q]`. `q` stops immediately, treating anything not yet reviewed as neither approved nor rejected.
6. If at least one patch was approved, saves the approved subset (path, excerpts, explanation, confidence, diff) as JSON under `%APPDATA%\fireback\patches\` - the artifact `fireback apply` reads. If none were approved, nothing is saved. Either way, **no file in your repository is touched.**

### How `apply` works

`fireback apply <patch-file>`:

1. Reads and Zod-validates the JSON patch file (defensively - it's just a file on disk, so a hand-edited or corrupted one is treated as untrusted input, not assumed well-formed).
2. Refuses up front if the patch set would touch more files than the configured limit (`--max-files`, default 20) - a hard cap on blast radius, checked before anything is created.
3. Refuses if the target repository has uncommitted changes, unless `--allow-dirty` is passed - applying on top of a dirty tree would mean the worktree (checked out from the last *commit*) silently doesn't reflect your in-progress edits, which is exactly the kind of surprise this system is designed to avoid.
4. Asks for one final confirmation (`Continue? [y/n]`), since this is the first command that writes anything at all.
5. Creates a new branch (`fireback/apply-<timestamp>`) at the repository's current commit, checked out into a **brand-new directory** under `%APPDATA%\fireback\worktrees\` via `git worktree add` - not your repository's working directory. This is the actual safety mechanism, not a permission flag: there is no code path that writes into your real working tree.
6. Re-validates every patch against the worktree's just-checked-out content (the exact same staleness/ambiguity logic from Milestone 5) - approving a patch doesn't mean applying it blindly; if the repository moved on since you approved it, that patch is skipped and reported, not force-applied.
7. Writes the still-valid patches' resulting content into the worktree, and does a best-effort syntax check on each changed file (a real Tree-sitter parse, checking for parse errors) - surfaced as a warning if a file doesn't parse cleanly afterward, but it's still applied (parse errors can be false positives; you get to decide, not the tool).
8. Commits everything to the new branch (skipped if nothing ended up valid - see below), then shows the **final diff**: a real `git diff` between the base commit and the new one, independent confirmation of exactly what changed.
9. Records the session (worktree path, branch, commit) in SQLite and prints its id, the worktree path, and next steps.

If every single patch turns out invalid at step 6, nothing is committed and the worktree/branch are cleaned up automatically - there's no value in leaving an empty session lying around.

`fireback discard <session-id>` is the rollback: `git worktree remove --force` plus `git branch -D`, then the session is marked discarded (calling it twice is harmless). `fireback sessions` lists open sessions for the current repository so you don't have to remember an id from earlier terminal output. Nothing here ever runs `git push`, `git merge`, or touches a remote - bringing an apply session's changes into your real branch is a manual `git merge <branch>` you run yourself, by design (this system has zero remote/push capability, not just a disabled one).

### How the verification tools work

`fireback test`/`lint`/`typecheck`/`build`:

1. Looks up a matching script in the repository's `package.json` - `test`→`test`, `lint`→`lint`, `build`→`build`, `typecheck`→`typecheck` or `type-check`. If none exists, refuses with a clear message rather than guessing how to invoke the underlying tool directly (no attempt to run a bare `tsc`/`eslint`/`vitest` binary - if your project doesn't define the script, add one).
2. Asks for confirmation (`About to run "npm run <script>" in <repo>. Continue? [y/n]`) - the one thing every command in this milestone has in common, since running a project-defined script is still running arbitrary code, just code the project's own maintainers wrote.
3. Runs it with a fixed argv array and `shell: false` - there is no shell in this path at all, so there's nothing to chain (`&&`, `;`, `|`) or redirect (`>`), by construction rather than by filtering.
4. Enforces a hard timeout (killing the process if exceeded) and caps stdout/stderr independently (further output is dropped, not buffered forever) - both configurable via `commands.timeoutMs`/`maxOutputBytes`.
5. Prints a structured result - PASSED/FAILED/TIMED OUT, exit code, duration, then stdout/stderr - and records it in the audit log.

`fireback git-status`/`git-diff` go through the exact same sandbox (timeout, output cap, structured result, audit log) but skip the confirmation prompt, since they're read-only.

Press Ctrl+C while any of these is running and it cancels cleanly (the child process is killed via an `AbortSignal`, not left orphaned) - "Cancelling..." prints and the command exits rather than hanging or leaving a background process behind.

The audit log (`fireback audit`) now records two kinds of entries - the original `ask`/`plan`/`patch` model interactions, and one line per command execution (command, exit code, timed-out flag, truncated flag, duration) - both printed by the same command, distinguished automatically.

### How `repair` works

`fireback repair <session-id> [--check test|lint|typecheck|build] [--max-attempts N]`:

1. Looks up the apply session (must still be open - a discarded session has no worktree left) and opens its worktree.
2. Asks for one confirmation, naming the check and the attempt cap, then runs that check. If it already passes, reports "resolved, 0 attempts" and stops immediately - no model call at all.
3. If it fails, extracts "the smallest useful error output": a short header (command, exit code, whether it timed out) plus the *tail* of stderr+stdout, capped to ~4000 characters. The tail, not the head, since virtually every CLI tool (tsc, eslint, vitest, a plain script) prints its final error summary at the end, after any verbose setup/progress output.
4. Uses that error text as the query into the same hybrid context retrieval `ask`/`plan`/`patch` use, then asks the model for a patch proposal using the exact same schema/validation/JSON-instructions as `patch` (factored into one shared module so the wording can't drift between the two).
5. Applies whatever's still valid directly into the *same* worktree and commits it (a repair attempt is just another commit on the session's existing branch, not a new session) - re-validating against current content first, exactly like `apply` does.
6. Re-runs the check. Passes → done. Still fails → loop back to step 3 with the new error, up to the attempt cap. If a fix attempt produces literally no applicable patches, that still counts as an attempt (with feedback fed back to the model for the next try) rather than stopping immediately - genuinely nothing changed, so nothing to re-check, but there's no reason to give up early either.
7. Stops for one of four reasons: **resolved** (check passed), **max-attempts** (default 3, hard-capped at 5 no matter what's requested), **max-duration** (a wall-clock budget for the whole loop, independent of any single command's own timeout), or **too-many-files** (a single attempt's proposal touched more files than the changed-file limit - an immediate stop, not something worth retrying).
8. Prints a full report (every attempt, what was applied/skipped, pass/fail after each), saves a JSON summary under `%APPDATA%\fireback\repairs\`, and updates the session's tracked commit - so `fireback sessions`/`discard` reflect the latest state including any repairs.

Every verification run and every repair proposal is recorded in the audit log, so the complete history of an attempt - not just the final outcome - is always inspectable via `fireback audit`.

One deliberate approximation: semantic search during repair looks up embeddings by the *original* repository's path (where you ran `fireback embed`), not the disposable worktree - the worktree's baseline content is identical to what was embedded (it's checked out from the same commit), so similarity ranking stays meaningful, while the actual file content shown to the model always comes from the worktree's current (possibly already-repaired) state.

### How memory works

Project memory is a small SQLite table (`memories`), scoped to a project by `project_id` exactly like apply sessions and embeddings. Each record has a fixed **category** (one of `product-requirements`, `architecture-decisions`, `coding-conventions`, `security-rules`, `naming-conventions`, `testing-requirements`, `important-file-locations`, `rejected-approaches`, `user-preferences`, `known-technical-debt`), free-text **source** (`user`, `assistant`, or `import`), optional **related files** and **confidence** (`high`/`medium`/`low`, the same vocabulary patches already use), and an **active** flag - "forgetting" a record sets `active = 0` rather than deleting it, so it stops being injected but isn't lost; `reactivate` flips it back, and `delete` is the only genuinely destructive, unrecoverable operation (and asks for confirmation).

**Two ways to create a record, one rule for both**: `memory add <text> --category <cat>` saves exactly what you typed, after showing you the record and asking for confirmation. `memory suggest <note>` instead sends your freeform note to the model, which classifies it into one of the ten categories and rewrites it as a single clear statement (reusing the exact same structured-output retry loop `plan`/`patch`/`repair` are built on) - but the result is only a *proposal*: it's shown to you the same way, and nothing is written until you approve it. Directly saved records get `source: "user"`; model-proposed ones get `source: "assistant"`, so you can always tell which is which later.

**Injection, not retrieval**: unlike file context (which is ranked and budget-limited because a repository can have thousands of files), every *active* memory record for a project is included in full, every time, in `ask`/`plan`/`patch`/`repair`'s system prompt - there's no relevance filtering or embedding-based selection. A project's memory list is expected to stay small (tens of entries, not thousands), and silently dropping a security rule because it didn't "match" the current question would be far worse than the extra tokens of always including everything. The block is clearly labeled (`PROJECT MEMORY (facts and rules... treat as authoritative background...)`) and appended after each command's existing system prompt, so it can never be confused with repository file content or an instruction embedded in a file.

**Import/export** comes in two deliberately different flavors. JSON is the full-fidelity, machine-oriented format: category, text, source, related files, and confidence all round-trip exactly, validated against a Zod schema on import (rejecting malformed files with a clear error rather than silently skipping bad entries). Markdown is the simple, human-oriented format - a flat `## category` heading followed by `- one bullet per fact` list, deliberately dropping source/confidence/related-files metadata, matching the plain bullet-list style the project's own spec used for its own memory example. That means you can hand-write or hand-edit a Markdown memory file directly (group facts under whichever category headings apply) and import it - unrecognized category headings, or bullets that appear before any heading, are rejected with an error naming the valid categories rather than silently mis-filing them.

### How indexing works

`fireback index` walks the repository (respecting the same ignore rules as everything else), and for each file:

1. Stats it. If the modification time matches what's stored, the file is skipped entirely (no read, no hash) - the fast path for the common case of "most files didn't change."
2. Otherwise reads it (same 1MB/binary limits as `cat`) and hashes the content. If the hash matches what's stored, only the stored mtime is refreshed - the file was touched but not actually edited, so nothing is re-parsed.
3. Otherwise it's new or actually changed: for `.ts`/`.tsx`/`.js`/`.jsx`/`.mjs`/`.cjs` files, Tree-sitter extracts functions, classes, interfaces, type aliases, enums, methods, exported `const` arrow-functions, and `import` specifiers, replacing whatever was previously stored for that file. Other file types still get a file row (path/language/hash) but no symbols.

Files that were indexed before but no longer exist on disk are removed (cascading to their symbols/imports) at the end of the run. `fireback reindex` does the same walk but skips all three fast-path checks, re-extracting everything - useful after upgrading Fireback itself, since the extraction logic might have changed even though your files haven't. `fireback index-status` just reads the stored counts, without touching the filesystem at all.

### Where things are stored

Fireback keeps its own operational data outside any repository you open, under `%APPDATA%\fireback\` (override with `FIREBACK_APP_DATA_DIR`):

- `state.json` — the path of the last-opened repository.
- `audit.log.jsonl` — one line per `ask`/`plan`/`patch`/repair-proposal (model interactions: timestamp, repo, question/task, model, context files, response size, duration) or per `test`/`lint`/`typecheck`/`build`/`git-status`/`git-diff`/repair-check (command executions: timestamp, repo, command, exit code, timed-out/truncated flags, duration). Inspect with `fireback audit`, delete with `fireback audit --clear`.
- `fireback.db` — a SQLite database (WAL mode) with one row per opened project, and per-project file/symbol/import/embedding/apply-session/memory tables. Each project row also now stores its `default_model` (used as a `--model`-equivalent override, blank = auto-resolve) and `permission_mode` (defaults to `explain-only`) - set from the desktop app's Settings tab, or directly via SQL if you're CLI-only for now (there's no CLI command for these yet, only the desktop UI). Delete the file to fully reset everything (including all project memory and settings); `fireback reindex`/`fireback embed --force` rebuild one project's structural index / embeddings respectively.
- `plans/*.md` — every plan `fireback plan` has ever generated, auto-saved with a timestamped, slugified filename.
- `patches/*.json` — every *approved* patch set from `fireback patch`, auto-saved the same way. Rejected/never-reviewed patches aren't saved anywhere.
- `worktrees/*` — one directory per (not-yet-discarded) `fireback apply` session. Each is a full, independent Git worktree checked out on its own `fireback/apply-*` branch, extended in place by any `fireback repair` runs against that session. `fireback discard <id>` removes one; deleting `fireback.db` doesn't clean these up by itself (they're tracked in the DB, but the directories/branches are real git state) - use `fireback discard` for every open session first, or run `git worktree prune` in the repo afterward if you delete the DB directly.
- `repairs/*.json` — every `fireback repair` run's summary (resolved or not, every attempt, the final error if unresolved), auto-saved with a timestamped filename.

## Test

```powershell
npm run test
npm run typecheck
```

Repository tests use real temporary Git repositories (`git init` in a temp dir) rather than mocks, since path safety and ignore-rule behavior need to be verified against a real filesystem. Ollama chat/tag calls remain mocked via `fetchImpl`. Symlink-escape tests are skipped automatically if the OS/user can't create symlinks (common on Windows without Developer Mode or admin rights). Indexer tests run real Tree-sitter parses and a real (temp-file) SQLite database rather than mocking either.

Retrieval/embedding tests use a small deterministic **fake embedding provider** (`test/helpers/fake-embedding-provider.ts`) instead of a real Ollama model: it represents text as a term-frequency vector over a fixed vocabulary, so cosine similarity between two texts is fully predictable from their shared vocabulary. This tests the actual ranking/fusion algorithm (`test/retrieval/hybrid-search.test.ts`, `test/retrieval/evaluation-fixtures.test.ts`) rather than a real model's semantic quality, per the project's requirement not to depend on a running model for tests. `test/retrieval/evaluation-fixtures.test.ts` is the "retrieval evaluation fixtures" deliverable: a small multi-domain fixture repo (auth/billing/notifications) with labeled (question → expected top file) cases, run end-to-end through the real `selectContext` pipeline. To sanity-check retrieval quality against your *actual* embedding model, swap the fake provider for a real `OllamaClient` in that file and rerun it manually - it's intentionally structured so that's a one-line change.

Planning and patching tests similarly use a **fake chat provider** (`test/helpers/fake-chat-provider.ts`) that returns scripted responses instead of calling a real model - this is what lets `test/structured-output.test.ts` (the shared retry/correction loop both `plan` and `patch` are built on), `test/planning/generate-plan.test.ts`, and `test/patching/generate-proposal.test.ts` deterministically verify invalid-JSON handling (including a case that never becomes valid and must raise the right typed error), without needing a real, possibly-flaky local model to misbehave on demand.

`test/patching/validate-patch.test.ts` exercises staleness/ambiguity/not-found/ignored-file detection and real diff generation against real fixture Git repos - not mocks - since this is the safety-critical logic protecting against applying a patch to the wrong (or no longer existing) content. `test/patching/patch-command.test.ts` is a full end-to-end test of `runPatchCommand` using a real `OllamaClient` with a mocked `fetchImpl` (the same technique as `test/ollama-client.test.ts`) against a real fixture repo, and explicitly asserts the target file's content is byte-for-byte unchanged after the command runs - proving the "never writes to the repository" boundary is real, not just documented.

`test/apply/` runs every worktree operation against **real git**, not mocks - `git worktree add`/`commit`/`diff`/`remove`/`branch -D` on real temporary repositories, because this is precisely the code where a mock would hide the bugs that matter (and did: an early version of these tests caught a real Windows `core.autocrlf` line-ending mismatch between what a fixture repo writes to disk and what a fresh worktree checks back out, now fixed by pinning `core.autocrlf=false` in the test fixture helper). `test/apply/apply-session.test.ts` is the key safety-property test: it applies a real patch in a real worktree and asserts the **main repository's file content is byte-for-byte unchanged** afterward, alongside coverage for the file-count limit (and that it refuses before creating anything), the dirty-working-tree guard (and its `--allow-dirty` override), a patch that goes stale between proposal and apply (auto-cleanup, no orphaned worktree), and a deliberately-broken replacement surfacing a parse warning while still being applied.

`test/sandbox/` also runs real processes rather than mocking `child_process` - real npm scripts (bodies are `node -e "..."` one-liners so tests stay fast without needing an actual toolchain installed), a real timeout that actually kills a 30-second sleep after 300ms, real output truncation, and a real Ctrl+C-style cancellation via `AbortController`. `test/sandbox/npm-invocation.test.ts` specifically locks in the Windows `npm-cli.js` behavior described above, and `test/sandbox/verify-command.test.ts` covers the CLI-layer approval prompt and audit logging (including that declining the prompt runs nothing and logs nothing, and that a missing script is rejected *before* ever prompting).

`test/repair/` tests the controlled repair loop end-to-end against **real fixture repos and real Git worktrees** (the same `createCommittedFixtureRepo` + `createWorktree`/`removeWorktree`/`deleteBranch` helpers `test/apply/` uses), with only the chat provider faked (`createFakeChatProvider`), since the whole point of these tests is proving the loop's control flow (attempt counting, stop reasons, commit-per-attempt) against real git and a real subprocess-run verification command. Five scenarios are covered: a genuine bug (`add(a,b){return a-b}`) that a scripted fix patch actually resolves on the first attempt (asserting the fix landed in the worktree, the original repo stayed untouched, and a real commit SHA was recorded); a check that already passes, returning `resolved:true` with zero attempts and no model call at all; a proposal that's permanently stale against the file content, which burns through every attempt without ever applying anything and stops with `max-attempts`; a proposal touching more files than `maxChangedFiles` allows, stopping immediately with `too-many-files`; and `maxDurationMs: -1` stopping with `max-duration` before a first attempt is even made. `extract-error.test.ts` covers the tail-truncation heuristic in isolation (command/exit-code header, stdout fallback when stderr is empty, keeping the *end* of long output rather than the start, and the timed-out case), and `save-report.test.ts` checks the saved JSON shape and filename convention under a temp app-data directory. One thing found only by running the *full* suite (not `test/repair/` in isolation): under full-suite parallel load, the first repair test occasionally hit a 5-second Vitest default timeout, and the next test's worktree cleanup then hit a transient Windows `EBUSY` from a file handle still closing after the subprocess exited. Fixed with explicit `20_000`ms per-test timeouts (matching the existing pattern in `test/sandbox/run-command.test.ts`) and `maxRetries`/`retryDelay` on the `fs.rm` cleanup call - confirmed fixed by rerunning the full suite twice with no flakiness.

`test/database/memories.test.ts` exercises the memory CRUD layer against a real temp SQLite database (insert/get/list with category and active-status filtering/ordering, update, active-toggle, delete), the same pattern as `test/database/apply-sessions.test.ts`. `test/memory/prompt-block.test.ts` and `test/memory/import-export.test.ts` are pure unit tests of the formatting/serialization logic (empty-memory-list edge case, category-tag formatting, JSON round-trip via the Zod-validated export shape, Markdown round-trip, and every Markdown parse-error case - an unknown category heading, a bullet before any heading, an unrecognized line). `test/memory/generate-proposal.test.ts` mirrors `test/patching/generate-proposal.test.ts` exactly, using the same fake chat provider to verify the retry/error-typing behavior for `memory suggest`'s structured output. `test/commands/memory-command.test.ts` is the full end-to-end suite against a real fixture repo and a real temp app-data directory: add (decline vs. approve), the full list/show/edit/forget/reactivate/delete lifecycle against a single record, `MemoryNotFoundError` for unknown ids, `suggest` against a mocked `OllamaClient` (approve-only save), and export-then-import round-trips (both JSON and Markdown) *into a different project*, proving memory is genuinely portable across repositories.

Two existing test files also gained a memory-injection assertion, proving the wiring described in "How memory works" actually reaches the model rather than just existing in the command code: `test/patching/patch-command.test.ts` pre-populates a memory record, runs `patch` against a mocked `fetchImpl`, and inspects the real outgoing HTTP request body for the `PROJECT MEMORY` block; `test/repair/repair-loop.test.ts` passes a `memories` option and inspects the fake chat provider's recorded system message the same way.

One correctness issue caught by `npm run typecheck` before any test ran: `MemoryProposalSchema`'s `relatedFiles` field originally used Zod's `.default([])`, which - only for schemas passed through `structured-output.ts`'s `z.ZodType<T>`-generic helper - silently widened the inferred type to `string[] | undefined` (a Zod Input/Output-conflation gotcha that every earlier schema happened to avoid, since none of them combined `.default()` with that generic helper). Fixed by making the field a plain required array instead (the system prompt already instructs the model to always include it, empty if there's nothing relevant) rather than changing the shared generic helper for one caller.

`apps/cli`'s own suite also gained tests for this milestone's refactor: `test/database/projects.test.ts` (the new `listRecentProjects` query - ordering, limit, and that re-opening a project moves it back to the front), and `test/commands/ask-stream.test.ts` / `test/commands/ask-command.test.ts`, which lock in that the `runAskStream`/`runAskCommand` split preserved behavior exactly (same context/token/done events, same printed console output, same audit-log entry, same memory injection) - using a real fixture repo and a mocked `OllamaClient` `fetchImpl`, the same technique as `patch-command.test.ts`.

Milestone 10b applied the same treatment to `plan`/`patch`: `test/commands/plan-core.test.ts` and `test/commands/patch-core.test.ts` test the new `runPlanCore`/`runPatchCore` directly (file-existence annotation, the saved plan file matching what's returned, exactly one audit entry regardless of how many generation rounds the stale-retry loop took), and `test/commands/plan-command.test.ts` (there was no prior test for `runPlanCommand` at all) locks in the CLI wrapper's printed output and its `--out` file-writing option. One test-only gotcha found while writing the retry-loop test: `fetchMock.mockResolvedValue(response)` reuses the *same* `Response` object across every call, but a `Response` body stream can only be read once - a second `fetch` call in the same test hit "ReadableStream is locked". Fixed by switching to `mockImplementation(() => makeChatStreamResponse(...))`, which builds a fresh `Response` (and stream) per call.

`apps/desktop` has its own `vitest.config.ts` (root `npm run test` runs it after `apps/cli`'s suite): `src/main/repository-service.test.ts` and `src/main/ask-service.test.ts` test the plain, Electron-free service functions against a real fixture repo and a real temp app-data directory - no Electron runtime needed at all, since these modules never import `electron`. Milestone 10b added `plan-service.test.ts` and `patch-service.test.ts` the same way (real fixture repo, mocked `OllamaClient` `fetchImpl`, asserting the IPC-trimmed shape - e.g. that file-existence annotations and diffs survive the trim), and `apply-service.test.ts`, which needed a *committed* fixture repo (a new `createCommittedFixtureRepo` helper, mirroring the CLI's) since applying goes through a real Git worktree - covering both a patch that applies cleanly (worktree changed, real repo untouched, a real commit) and one that's gone stale by apply time (`discardedEmpty: true`). `src/main/ipc.test.ts` mocks the `"electron"` module itself (`vi.mock("electron", ...)`, recording `ipcMain.handle` registrations into a map) to verify `registerIpcHandlers` wires each IPC channel to the right service function, without needing a real IPC transport - the `plan:generate`/`patch:propose`/`patch:apply` handlers aren't individually invoked in that file since they'd need real-model fetch-mocking already covered directly at the service-function level. The React components (`RepositorySelector`, `ChatPanel`, and now `PlanPanel`/`PatchReviewPanel`) are tested with `@testing-library/react` + jsdom against a fake `window.fireback` API (`test/helpers/fake-fireback-api.ts` - the same fake-provider DI pattern as `createFakeChatProvider`), covering the open/pick-folder/error flows, the full streamed-ask lifecycle, plan rendering (assumptions/relevant-files/steps/risks/the "requires close review" badge), and the patch review flow (valid vs. rejected patches rendered differently, checkbox approval, only-checked patches sent to `applyPatches`, and the discarded-empty apply outcome). One environment-specific fix needed here: React Testing Library's automatic per-test cleanup only self-registers when Vitest's `globals: true` mode is active; since this project doesn't use that mode (consistent with the CLI's explicit-imports style), `test/setup.ts` wires `afterEach(() => cleanup())` explicitly - without it, renders accumulated across tests in the same file and later queries matched multiple stale elements.

Milestone 10c added `test/database/projects.test.ts` coverage for the new `default_model`/`permission_mode` columns (defaults for a brand-new project, setting/clearing each, that they persist), and on the desktop side: `verify-service.test.ts` (a real fixture repo with an actual `npm run test` script, asserting a real audit-log entry, plus the not-configured path), and `repository-service.test.ts` gained cases for `setPermissionMode`/`setDefaultModel`/`getCurrentPermissionMode`/`getCurrentDefaultModel`/`getPermissionModeForRepo` - including that settings can be changed for a repo that's never been opened yet. `ipc.test.ts` specifically exercises the permission gate: opening a repo (defaulting to `explain-only`) and confirming `plan:generate`/`patch:propose`/`patch:apply`/`verify:run` all reject with a "permission mode" error, then confirming `patch:apply` succeeds once the mode is raised to `approved-editing` - proving the enforcement is real, not just present in the renderer. `VerificationPanel.test.tsx` and `SettingsPanel.test.tsx` cover PASSED/FAILED/not-configured rendering and that changing the permission-mode or model dropdown calls the right IPC method and reports the update back to `App.tsx`. One `tsc`-only issue (invisible to Vitest's esbuild-based transform, only caught by the separate `npm run typecheck` pass): inline mock return objects like `{ ranAt: true, ... }` get widened to `{ ranAt: boolean, ... }` by contextual inference unless the function's return type is annotated explicitly as the discriminated union - fixed by adding explicit `Promise<T>` return-type annotations to the affected test mocks (this recurred in 10d's tests too, for the same reason).

Milestone 10d needed no new `apps/cli` tests at all, since it added no CLI backend code - only new desktop-side tests: `memory-service.test.ts` (create-on-first-use, category/active filtering, edit/delete against real fixture repos and a real temp app-data directory, `suggestMemory` against a mocked `OllamaClient` asserting exactly one audit entry and *no* saved record, and an export-then-import round trip into a different project using real files under the temp app-data dir) and `audit-service.test.ts` (empty-before-anything-logged, reflecting real `appendAuditEntry` calls, `limit`, and clearing). `ipc.test.ts` grew a `showSaveDialogMock` alongside the existing `showOpenDialogMock` to cover `memory:export`/`memory:import-preview`, now asserting all 24 registered channels (up from 12 in 10c) and round-tripping add→list→edit→set-active→delete and export→(mocked file picker)→import-preview→import-confirm end to end. `MemoryPanel.test.tsx` and `HistoryPanel.test.tsx` cover the renderer flows (list/add/suggest-and-approve/forget-reactivate/delete-with-`window.confirm`/import-preview-and-confirm; most-recent-first ordering and clear-with-confirmation) against the fake `window.fireback` API, extended with defaults for every new method.

**What could not be verified here (Milestone 10)**: launching a real Electron `BrowserWindow` and visually confirming the UI renders and streams correctly. This sandboxed environment sets `ELECTRON_RUN_AS_NODE=1`, which makes `require('electron')` return a plain path string instead of the real API - a deliberate-looking guard against spawning GUI subprocesses in an automated environment, not something to work around. Everything short of that final step was verified for real across all four slices, including tracing two genuine crashes to their root cause in 10a before hitting this wall.

Milestone 11 added two real `apps/cli` tests alongside the VS Code package's own suite: `test/commands/ask-stream.test.ts` gained a case asserting `explicitContext` skips hybrid retrieval entirely (exactly one context item, `reason: "explicitly selected"`, and the exact selected text reaching the outgoing HTTP request body), and `test/commands/patch-core.test.ts` gained a case asserting `focusContext` items always come first in `contextItems`, ahead of anything hybrid search finds.

`apps/vscode-extension` has its own `vitest.config.ts` and its own `tsconfig.typecheck.json` (deliberately separate from `tsconfig.json`, the one `npm run build` actually uses) - the build config keeps `rootDir: "src"`/`outDir: "dist"` so `tsc` emits a flat `dist/extension.js` matching `package.json`'s `"main"` field, and explicitly excludes `**/*.test.ts` from that build; the typecheck config drops `rootDir` and includes both `src` and the top-level `test/` helper directory, mirroring how desktop's `tsconfig.node.json` (no `rootDir`, used only for `noEmit` typechecking) differs from its actual `electron-vite build` step. Splitting these avoided a `TS6059` rootDir violation the moment a colocated test file imports a fixture helper from outside `src/`.

`services/ask-service.test.ts`, `patch-service.test.ts`, and `apply-service.test.ts` follow the exact same pattern established for desktop's equivalents: a real fixture Git repository (a new `test/helpers/fixture-repo.ts`, a near-identical duplicate of desktop's - consistent with the "small adapter files, not a shared package" call made for this milestone) and a mocked `OllamaClient` `fetchImpl`, never a real model or a real VS Code instance. `apply-service.test.ts` in particular reuses desktop's exact scenarios (a patch that applies cleanly in an isolated worktree while the real repo stays byte-for-byte untouched; a patch that's gone stale by apply time reporting `discardedEmpty: true`), since the underlying function is nearly identical.

Command-wiring tests use `vi.mock("vscode", () => ({...}))` - the direct VS Code analogue of desktop's `vi.mock("electron", ...)` in `ipc.test.ts`, and confirmed early on (via a small throwaway experiment) that Vitest can mock a module specifier with no real installed package behind it at all, unlike Jest's `virtual: true` requirement for the same thing. `extension.test.ts` asserts `activate()` registers a handler for every one of the five contributed command ids (mirroring `ipc.test.ts`'s "registers a handler for every expected channel" test) and that `fireback.openChat` reveals the chat panel. `selection.test.ts` covers `getSelectionContext()`'s four real branches (no active editor, no workspace folder, a real selection range, and the whole-document fallback when nothing is selected) with a fake `TextDocument`/`Selection` rather than any real VS Code objects. `review-and-apply.test.ts` is the most logic-dense of these: a `FakeQuickPick` class stands in for `vscode.QuickPick` (recording `onDidAccept`/`onDidHide`/`onDidTriggerItemButton` subscriptions with test-only `fire*` methods to drive it like a real click would) and covers all seven real branches - no results at all, every patch invalid, a diff-button click, an accepted selection applying successfully, a dismissed-without-accepting QuickPick applying nothing, `discardedEmpty` reporting as a warning rather than a success message, and `applyApprovedPatches` throwing. Each of the four command files (`explain-code.ts`, `propose-fix.ts`, `generate-tests.ts`, `send-to-agent.ts`) has its own wiring test mocking its direct dependencies (`selection.ts`, `services/*.ts`, `review-and-apply.ts`, `status-bar.ts`) rather than re-testing logic already covered at the service/review-and-apply level - e.g. `propose-fix.test.ts` confirms the no-selection and cancelled-input-box paths stop before calling `buildClient` at all, and that a generation failure calls `setErrorStatus`/shows an error without ever reaching `reviewAndApplyPatches`.

**What could not be verified here (Milestone 11)**: launching a real VS Code Extension Development Host and visually confirming the webview renders, the QuickPick/diff-view behave correctly, and the status bar updates live - the same class of sandboxed-environment limitation as Milestone 10's Electron caveat, for the same underlying reason (this environment cannot spawn a real GUI application window). `.vscode/launch.json`/`tasks.json` are provided specifically so a real user, in a real VS Code window, can do this the moment they read this README - see the Manual Verification Checklist below.

## Manual Verification Checklist

Milestone 0/1/2/3/4/5/6/7/8/9 items still apply. Milestone 10a items still apply too - **these need a real desktop environment** (not the sandboxed one this milestone was built in - see the Status/Test sections above for what was and wasn't verified here):

- [ ] `npm run build:cli && npm run desktop` opens a real Electron window without any console errors.
- [ ] With no repository ever opened, the window shows "No repository open" and no tabs/panels.
- [ ] Clicking "Open folder..." shows a native folder picker; choosing a Git repository opens it, shows its path, and reveals the Chat/Plan/Patches tabs.
- [ ] Choosing a non-Git folder shows a clear inline error instead of crashing or silently doing nothing.
- [ ] After opening a couple of different repositories, they appear as clickable buttons in the "recent" list (excluding whichever one is currently open); clicking one switches to it.
- [ ] Quit and relaunch the app - the previously-open repository is restored automatically (via `getCurrentRepository`).
- [ ] Asking a question in the Chat tab (with Ollama running) shows a "Context used" list before the answer, then streams the answer token-by-token rather than appearing all at once.
- [ ] Stopping the Ollama server and asking a question shows the connection error inline in the chat, rather than hanging indefinitely or crashing the app.
- [ ] `fireback ask "..."` (CLI) and the desktop chat panel agree on which repository is "current" - opening one in either place updates the other.

New for Milestone 10b:

- [ ] In the Plan tab, describe a task that touches an existing file and a plausible new one - the plan shows the new file marked distinctly (e.g. "(new file)") from the existing one, and "Saved to:" points at a real file under `%APPDATA%\fireback\plans\`.
- [ ] A task the model judges security/auth-sensitive shows the "Requires close review" badge; an innocuous task doesn't.
- [ ] In the Patches tab, propose a change to a real file - the valid patch shows a checkbox, its diff colored (green additions, red removals), and its explanation/confidence; the "Apply" button stays disabled until at least one is checked.
- [ ] Leave a patch unchecked and apply only the checked one(s) - confirm via `fireback sessions` (CLI) that only the applied file(s) show up as changed, and the unchecked one's content is untouched in the resulting worktree.
- [ ] Manually edit a file so a previously-proposed patch's original excerpt no longer matches, then try applying it - the panel shows "None of the selected patches were still valid; nothing was applied," not a crash or a silent no-op.
- [ ] After a successful apply from the Patches tab, `fireback sessions` (CLI) shows the new session, and `fireback discard <id>` cleans it up exactly like a CLI-created session would.

New for Milestone 10c:

- [ ] A freshly-opened repository defaults to "Explain Only" in the Settings tab, and only the Chat, Memory, History, and Settings tabs are visible - Plan/Patches/Verify aren't shown at all.
- [ ] Raising the mode to "Plan Only" reveals the Plan tab; raising it further to "Suggest Changes" additionally reveals Patches and Verify; the mode's description text updates immediately when you change the dropdown.
- [ ] At "Suggest Changes" (not yet "Approved Editing"), propose a patch in the Patches tab - the "Apply" button is visible but disabled, with a note that Approved Editing or higher is required. Raising the mode to "Approved Editing" enables it without needing to re-propose.
- [ ] In the Verify tab, run each of Test/Lint/Typecheck/Build against a project that has all four scripts - each shows PASSED/FAILED, exit code, duration, and stdout/stderr; running one against a project missing that script shows a clear "not configured" message instead of an error.
- [ ] In the Settings tab, the Model dropdown lists your actually-installed Ollama models (matching `fireback models`); picking one and then asking a question in the Chat tab uses that model (cross-check via `fireback audit`, which records the model used).
- [ ] Clearing the model back to "(auto)" and asking again falls back to the configured default / auto-resolved model, same as the CLI with no `--model` flag.
- [ ] Quit and relaunch the app - the permission mode and model you set are still there (they're stored in `fireback.db`, not just in-memory).

New for Milestone 10d:

- [ ] In the Memory tab, add a record directly (pick a category, type text) - it appears in the list immediately; filtering by category and toggling "Include forgotten" behave as expected.
- [ ] Type a freeform note into "Suggest from a note" - the model's classified proposal appears with a category/confidence; clicking "Discard" saves nothing (confirm via the list not changing), clicking "Save this memory" adds it with source "assistant".
- [ ] Click "Forget" on a record - it disappears from the default list but reappears with "Include forgotten" checked, shown as inactive; "Reactivate" brings it back to the default list.
- [ ] Click "Delete" on a record - a native confirmation dialog appears; cancelling leaves it untouched, confirming removes it permanently (it doesn't reappear even with "Include forgotten" checked).
- [ ] Export memory as JSON, then as Markdown, via the native save dialog - both files are created at the chosen path with the expected content (cross-check against `fireback memory export` output for the same project).
- [ ] Import a previously-exported file via the native open dialog - a preview list appears before anything is saved; clicking "Confirm Import" adds the records, "Cancel" adds nothing.
- [ ] In the History tab, entries appear most-recent-first and reflect real activity from other tabs (an `ask`, a `verify:run`, a `memory suggest`); "Clear log" asks for confirmation and empties the list.
- [ ] `npm run test` — all tests pass across `apps/cli`, `apps/desktop`, and `apps/vscode-extension` (some symlink tests may show as skipped, that's expected on Windows).

New for Milestone 11 - **these need a real VS Code window** (press F5 per the VS Code Extension section above; not verifiable in the sandboxed environment this milestone was built in):

- [ ] Pressing F5 opens an Extension Development Host window without errors in the Debug Console; the status bar shows a "Fireback: Idle" item.
- [ ] `Ctrl+Shift+P` → "Fireback: Open Chat" opens a webview panel; asking a question (with Ollama running and a folder open) shows a "Context:" line before the answer, then streams the answer token-by-token.
- [ ] Typing directly into the chat's input box shows your own message immediately (no visible delay waiting on the model), followed by the streamed answer.
- [ ] Selecting some code, right-clicking, and choosing "Fireback: Explain Selected Code" opens/reveals the chat panel with a labeled turn (e.g. "Explain the selected code in src/x.ts:12-18") and an explanation that's actually about the selected code, not the whole repository.
- [ ] Selecting code with an obvious issue, right-clicking, and choosing "Fireback: Propose Fix for Selected Code" prompts for a description, then shows a QuickPick of proposed changes with checkboxes (all pre-checked) and confidence/explanation as the description/detail text.
- [ ] Clicking the diff icon next to a QuickPick item opens VS Code's native diff editor comparing the current content to the proposed content, without writing anything to disk yet.
- [ ] Unchecking one proposed change and accepting the QuickPick (Enter) shows an "Applied N change(s) on branch..." notification; `fireback sessions` (CLI, same repo) shows the new session, and the unchecked file's content is unchanged in the resulting worktree.
- [ ] Dismissing the QuickPick with Escape instead of accepting applies nothing at all (no notification, no new session).
- [ ] "Fireback: Generate Tests for Selected Code" runs without prompting for a task description (unlike Propose Fix) and produces a proposal aimed at test coverage for the selection.
- [ ] With no editor open (or no selection), "Fireback: Propose Fix"/"Generate Tests" show a clear warning instead of erroring or doing nothing silently.
- [ ] "Fireback: Send Task to Local Agent" prompts for a free-form task with no selection required, and works from any file (or no file) as long as a folder is open.
- [ ] Stopping the Ollama server and running any of the four generating commands shows the connection error via `showErrorMessage` and resets the status bar to idle, rather than hanging or leaving it stuck on "Thinking...".
- [ ] `fireback ask "..."` (CLI), the desktop chat panel, and the VS Code chat panel all agree on repository state where it's shared (`fireback.db`, the audit log) - a memory record or apply session created in one is visible via the others (`fireback memory list`, `fireback sessions`).

## Project Layout (Milestone 10 + 11, complete)

```text
ForgeMind/
├── apps/
│   ├── cli/
│   │   ├── src/
│   │   │   ├── commands/         CLI subcommand handlers (open, ls, search, cat, map, ask, ask-stream, plan, plan-core, patch, patch-core, apply, discard, sessions, repair, memory, test, lint, typecheck, build, git-status, git-diff, audit, index, reindex, index-status, embed, health, models)
│   │   │   ├── repository/       Repository Service: path safety, ignore rules, git check, fs tools
│   │   │   ├── context/          Hybrid (keyword + semantic) context selection, shared by `ask`, `plan`, and `patch`; explicit-context.ts (ExplicitContextInput, used by the VS Code extension to pin an editor selection)
│   │   │   ├── indexer/          Language detection, Tree-sitter symbol/import extraction, incremental orchestration
│   │   │   ├── retrieval/        Chunking, vector math, embedding orchestration, hybrid search/RRF fusion
│   │   │   ├── planning/         TaskPlanSchema, file-existence checks, Markdown/console rendering
│   │   │   ├── patching/         PatchProposalSchema, staleness/ambiguity validation, unified diffs, approval loop, save
│   │   │   ├── apply/            Git worktree operations, apply-time re-validation, parse-check, session orchestration + rollback
│   │   │   ├── sandbox/          Command allowlist/timeout/output-cap/cancellation runner, npm script resolution, read-only git commands
│   │   │   ├── repair/           Bounded auto-repair loop: error extraction, context+patch generation reusing `patching/`, apply-and-recheck, stop-reason logic, report render/save
│   │   │   ├── memory/           MemoryProposalSchema, prompt-injection formatting, JSON/Markdown import-export, console rendering
│   │   │   ├── structured-output.ts  Shared JSON-schema-constrained generation + validate/retry loop (used by planning, patching, and memory)
│   │   │   ├── database/         better-sqlite3 connection/schema + projects (incl. default_model/permission_mode)/files/symbols/imports/embeddings/apply-sessions/memories data access
│   │   │   ├── app-data.ts       Fireback's own state (last-opened repo), outside any opened repo
│   │   │   ├── audit-log.ts      Append-only JSONL audit log (model-interaction | command-execution entries)
│   │   │   ├── current-repository.ts  Resolves --repo override or the last-opened repository
│   │   │   ├── resolve-model.ts  Shared model-selection logic (`ask`, `plan`, `patch`)
│   │   │   ├── slug.ts           Shared filename slugify/timestamp helpers (plan/patch/apply auto-naming)
│   │   │   ├── config.ts, errors.ts, ollama-client.ts, types.ts   (from Milestone 0; embed() in M3, chatStream format in M4)
│   │   │   └── index.ts          Commander-based entrypoint
│   │   └── test/                 Vitest tests: fixture Git repos (incl. real worktrees), real Tree-sitter parses, temp SQLite databases, fake embedding/chat providers, real sandboxed processes
│   ├── desktop/                  Electron + React desktop app (Milestone 10)
│       ├── src/
│       │   ├── main/             Node.js main process: repository-service.ts, ask-service.ts, plan-service.ts, patch-service.ts, apply-service.ts, verify-service.ts, memory-service.ts, audit-service.ts (all Electron-free, unit-tested directly), permission.ts (tier-gate), ipc.ts (ipcMain/dialog wiring), index.ts (BrowserWindow bootstrap)
│       │   ├── preload/          contextBridge-exposed `window.fireback` API (contextIsolation on, nodeIntegration off)
│       │   ├── renderer/         React app: App.tsx (permission-gated tab bar), components/RepositorySelector.tsx, components/ChatPanel.tsx, components/PlanPanel.tsx, components/PatchReviewPanel.tsx, components/VerificationPanel.tsx, components/SettingsPanel.tsx, components/MemoryPanel.tsx, components/HistoryPanel.tsx, components/DiffView.tsx
│       │   └── shared/           IPC message/data types shared by main, preload, and renderer
│       ├── test/                 Shared test helpers (fixture-repo incl. createCommittedFixtureRepo, fake window.fireback API) + Vitest setup
│       ├── electron.vite.config.ts, vitest.config.ts, tsconfig.node.json, tsconfig.web.json
│       └── package.json          Depends on `@fireback/cli` as a workspace package
│   └── vscode-extension/         VS Code extension (Milestone 11)
│       ├── src/
│       │   ├── services/         client.ts, ask-service.ts, patch-service.ts, apply-service.ts - thin adapters over `@fireback/cli/dist/*`, no IPC layer needed (same process)
│       │   ├── commands/         explain-code.ts, propose-fix.ts, generate-tests.ts, send-to-agent.ts
│       │   ├── extension.ts      Activation entrypoint: status bar, diff content provider, command registration
│       │   ├── chat-panel.ts     Singleton webview panel (repository-aware chat)
│       │   ├── webview-html.ts   Static HTML/CSS/JS for the chat webview (CSP, message rendering)
│       │   ├── review-and-apply.ts  Shared QuickPick review/apply flow for Propose Fix, Generate Tests, Send Task to Local Agent
│       │   ├── diff-provider.ts  `fireback-diff:` TextDocumentContentProvider backing VS Code's native diff editor
│       │   ├── selection.ts      Reads the active editor's selection as an ExplicitContextInput
│       │   └── status-bar.ts     Persistent status-bar item (idle/working/error)
│       ├── test/helpers/         fixture-repo.ts (a small duplicate of desktop's, per the "no packages/core yet" decision)
│       ├── tsconfig.json (build, rootDir: src), tsconfig.typecheck.json (typecheck, includes test/), vitest.config.ts
│       └── package.json          Depends on `@fireback/cli` as a workspace package; contributes 5 commands + 3 context-menu entries
├── .vscode/
│   ├── launch.json                "Run Fireback Extension" (F5 → Extension Development Host)
│   └── tasks.json                 Build task run automatically before that launch
├── fireback.config.example.json
├── package.json                   npm workspaces root
└── tsconfig.base.json
```

`packages/repository`, `packages/indexer`, `packages/retrieval`, `packages/planning`, `packages/patching`, `packages/apply`, `packages/sandbox`, `packages/repair`, and `packages/memory` (per the long-term architecture) still haven't been split into their own workspace packages. `apps/vscode-extension` is now a genuine **third** consumer of `@fireback/cli` (after the CLI itself and `apps/desktop`) - the trigger point flagged in Milestone 10 for reconsidering a `packages/core` extraction - and the decision, on reaching that point, was to **not** do it: see the Status section above for the full reasoning (a handful of small duplicated adapter files vs. a large, unplanned cross-cutting refactor riding along with an already-large milestone). Revisit once a fourth consumer appears, or once any consumer's adapter layer grows real logic beyond pass-through calls into `@fireback/cli`.
