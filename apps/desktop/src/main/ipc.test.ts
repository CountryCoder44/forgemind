import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCommittedFixtureRepo, createFixtureRepo, type FixtureRepo } from "../../test/helpers/fixture-repo.js";

interface FakeIpcMainInvokeEvent {
  sender: { send: (channel: string, ...args: unknown[]) => void };
}

/**
 * ipc.ts's only Electron dependency is the "electron" module itself (ipcMain.handle, dialog) -
 * mocked here the same way the CLI mocks fetchImpl for Ollama, so registerIpcHandlers's actual
 * wiring logic (which channel calls which service function) is exercised for real.
 */
const handlers = new Map<string, (event: FakeIpcMainInvokeEvent, ...args: unknown[]) => unknown>();
const showOpenDialogMock = vi.fn();
const showSaveDialogMock = vi.fn();

vi.mock("electron", () => ({
  default: {
    ipcMain: {
      handle: (channel: string, fn: (event: FakeIpcMainInvokeEvent, ...args: unknown[]) => unknown) => {
        handlers.set(channel, fn);
      }
    },
    dialog: {
      showOpenDialog: (...args: unknown[]) => showOpenDialogMock(...args),
      showSaveDialog: (...args: unknown[]) => showSaveDialogMock(...args)
    }
  }
}));

describe("registerIpcHandlers", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let previousAppDataDirEnv: string | undefined;

  beforeEach(async () => {
    handlers.clear();
    showOpenDialogMock.mockReset();
    showSaveDialogMock.mockReset();
    repo = await createFixtureRepo({ "src/index.ts": "export const a = 1;\n" });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-desktop-ipc-appdata-"));
    previousAppDataDirEnv = process.env.FIREBACK_APP_DATA_DIR;
    process.env.FIREBACK_APP_DATA_DIR = appDataDir;

    const { registerIpcHandlers } = await import("./ipc.js");
    registerIpcHandlers(() => null);
  });

  afterEach(async () => {
    process.env.FIREBACK_APP_DATA_DIR = previousAppDataDirEnv;
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("registers a handler for every expected channel", () => {
    expect([...handlers.keys()].sort()).toEqual(
      [
        "ask:start",
        "plan:generate",
        "patch:propose",
        "patch:apply",
        "verify:run",
        "models:list",
        "project:set-default-model",
        "project:set-permission-mode",
        "repository:get-current",
        "repository:list-recent",
        "repository:open",
        "repository:pick-and-open",
        "memory:list",
        "memory:add",
        "memory:suggest",
        "memory:save-suggested",
        "memory:edit",
        "memory:set-active",
        "memory:delete",
        "memory:export",
        "memory:import-preview",
        "memory:import-confirm",
        "audit:list",
        "audit:clear"
      ].sort()
    );
  });

  it("repository:open invokes openRepositoryAndRemember and returns a summary", async () => {
    const handler = handlers.get("repository:open")!;
    const summary = (await handler({ sender: { send: vi.fn() } }, repo.dir)) as { rootPath: string; fileCount: number };
    expect(summary.fileCount).toBe(1);
  });

  it("repository:pick-and-open returns null when the dialog is cancelled", async () => {
    showOpenDialogMock.mockResolvedValue({ canceled: true, filePaths: [] });
    const handler = handlers.get("repository:pick-and-open")!;
    const result = await handler({ sender: { send: vi.fn() } });
    expect(result).toBeNull();
  });

  it("repository:pick-and-open opens whatever folder the dialog returns", async () => {
    showOpenDialogMock.mockResolvedValue({ canceled: false, filePaths: [repo.dir] });
    const handler = handlers.get("repository:pick-and-open")!;
    const result = (await handler({ sender: { send: vi.fn() } })) as { rootPath: string } | null;
    expect(result?.rootPath).toBeDefined();
  });

  it("repository:get-current returns null before anything has been opened", async () => {
    const handler = handlers.get("repository:get-current")!;
    expect(await handler({ sender: { send: vi.fn() } })).toBeNull();
  });

  it("project:set-permission-mode and project:set-default-model persist and are reflected by repository:get-current", async () => {
    await handlers.get("repository:open")!({ sender: { send: vi.fn() } }, repo.dir);

    const afterMode = (await handlers.get("project:set-permission-mode")!(
      { sender: { send: vi.fn() } },
      repo.dir,
      "approved-editing"
    )) as { permissionMode: string };
    expect(afterMode.permissionMode).toBe("approved-editing");

    const afterModel = (await handlers.get("project:set-default-model")!(
      { sender: { send: vi.fn() } },
      repo.dir,
      "qwen2.5-coder:7b"
    )) as { defaultModel?: string };
    expect(afterModel.defaultModel).toBe("qwen2.5-coder:7b");

    const current = (await handlers.get("repository:get-current")!({ sender: { send: vi.fn() } })) as {
      permissionMode: string;
      defaultModel?: string;
    };
    expect(current.permissionMode).toBe("approved-editing");
    expect(current.defaultModel).toBe("qwen2.5-coder:7b");
  });

  it("rejects plan:generate, patch:propose, patch:apply, and verify:run when the current mode is too low", async () => {
    await handlers.get("repository:open")!({ sender: { send: vi.fn() } }, repo.dir);
    // Default mode is explain-only - every gated channel should reject before doing any real work.

    await expect(handlers.get("plan:generate")!({ sender: { send: vi.fn() } }, "task")).rejects.toThrow(
      /permission mode/i
    );
    await expect(handlers.get("patch:propose")!({ sender: { send: vi.fn() } }, "task")).rejects.toThrow(
      /permission mode/i
    );
    await expect(handlers.get("verify:run")!({ sender: { send: vi.fn() } }, "test")).rejects.toThrow(/permission mode/i);
    await expect(
      handlers.get("patch:apply")!(
        { sender: { send: vi.fn() } },
        { repoPath: repo.dir, task: "t", model: "m", summary: "s", patches: [] }
      )
    ).rejects.toThrow(/permission mode/i);
  });

  it("allows patch:apply once the repo's mode is raised to approved-editing", async () => {
    // Needs a real commit - unlike the permission-rejection test above, this one runs through to
    // actual worktree creation, which requires a resolvable HEAD.
    const committedRepo = await createCommittedFixtureRepo({ "src/index.ts": "export const a = 1;\n" });
    try {
      await handlers.get("repository:open")!({ sender: { send: vi.fn() } }, committedRepo.dir);
      await handlers.get("project:set-permission-mode")!(
        { sender: { send: vi.fn() } },
        committedRepo.dir,
        "approved-editing"
      );

      const result = (await handlers.get("patch:apply")!(
        { sender: { send: vi.fn() } },
        { repoPath: committedRepo.dir, task: "t", model: "m", summary: "s", patches: [] }
      )) as { discardedEmpty: boolean };
      // No patches were sent, so this legitimately applies nothing - the point is it wasn't rejected on permission grounds.
      expect(result.discardedEmpty).toBe(true);
    } finally {
      await committedRepo.cleanup();
    }
  }, 20_000);

  it("memory:add, memory:list, memory:edit, memory:set-active, and memory:delete round-trip a record", async () => {
    const added = (await handlers.get("memory:add")!(
      { sender: { send: vi.fn() } },
      repo.dir,
      { category: "user-preferences", text: "Original" }
    )) as { id: number };

    const list = (await handlers.get("memory:list")!({ sender: { send: vi.fn() } }, repo.dir)) as { id: number }[];
    expect(list.map((m) => m.id)).toEqual([added.id]);

    const edited = (await handlers.get("memory:edit")!(
      { sender: { send: vi.fn() } },
      added.id,
      { text: "Revised" }
    )) as { text: string };
    expect(edited.text).toBe("Revised");

    const forgotten = (await handlers.get("memory:set-active")!(
      { sender: { send: vi.fn() } },
      added.id,
      false
    )) as { active: boolean };
    expect(forgotten.active).toBe(false);

    await handlers.get("memory:delete")!({ sender: { send: vi.fn() } }, added.id);
    const afterDelete = (await handlers.get("memory:list")!(
      { sender: { send: vi.fn() } },
      repo.dir,
      undefined,
      true
    )) as unknown[];
    expect(afterDelete).toHaveLength(0);
  });

  it("memory:export writes the chosen format to wherever the save dialog points, and returns null when cancelled", async () => {
    await handlers.get("memory:add")!({ sender: { send: vi.fn() } }, repo.dir, { category: "user-preferences", text: "A fact." });

    showSaveDialogMock.mockResolvedValueOnce({ canceled: true });
    expect(await handlers.get("memory:export")!({ sender: { send: vi.fn() } }, repo.dir, "json")).toBeNull();

    const exportPath = path.join(appDataDir, "out.json");
    showSaveDialogMock.mockResolvedValueOnce({ canceled: false, filePath: exportPath });
    const result = (await handlers.get("memory:export")!({ sender: { send: vi.fn() } }, repo.dir, "json")) as {
      path: string;
      count: number;
    };
    expect(result.count).toBe(1);
    const written = await fs.readFile(exportPath, "utf8");
    expect(written).toContain("A fact.");
  });

  it("memory:import-preview then memory:import-confirm round-trips records from a file picked via the open dialog", async () => {
    const importPath = path.join(appDataDir, "in.json");
    await fs.writeFile(
      importPath,
      JSON.stringify([{ category: "user-preferences", text: "Imported fact.", source: "user", relatedFiles: [] }]),
      "utf8"
    );
    showOpenDialogMock.mockResolvedValueOnce({ canceled: false, filePaths: [importPath] });

    const preview = (await handlers.get("memory:import-preview")!({ sender: { send: vi.fn() } })) as {
      path: string;
      format: string;
      records: { text: string }[];
    };
    expect(preview.format).toBe("json");
    expect(preview.records).toHaveLength(1);

    const imported = await handlers.get("memory:import-confirm")!({ sender: { send: vi.fn() } }, repo.dir, preview.records);
    expect(imported).toBe(1);

    const list = (await handlers.get("memory:list")!({ sender: { send: vi.fn() } }, repo.dir)) as { text: string }[];
    expect(list.map((m) => m.text)).toEqual(["Imported fact."]);
  });

  it("audit:list and audit:clear expose and reset the audit log", async () => {
    const { appendAuditEntry } = await import("@fireback/cli/dist/audit-log.js");
    await appendAuditEntry(appDataDir, {
      type: "command-execution",
      timestamp: new Date().toISOString(),
      repoPath: repo.dir,
      command: "npm run test",
      exitCode: 0,
      timedOut: false,
      truncated: false,
      durationMs: 50
    });

    const entries = (await handlers.get("audit:list")!({ sender: { send: vi.fn() } })) as unknown[];
    expect(entries).toHaveLength(1);

    await handlers.get("audit:clear")!({ sender: { send: vi.fn() } });
    expect(await handlers.get("audit:list")!({ sender: { send: vi.fn() } })).toEqual([]);
  });
});
