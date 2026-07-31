import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectContext } from "../../src/context/select-context.js";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { replaceEmbeddingsForFile } from "../../src/database/embeddings.js";
import { upsertProject } from "../../src/database/projects.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { indexRepository } from "../../src/indexer/index-repository.js";
import { createFakeEmbeddingProvider } from "../helpers/fake-embedding-provider.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("selectContext", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("ranks files by filename and content keyword matches, with reasons", async () => {
    repo = await createFixtureRepo({
      "src/login-controller.ts": "export const x = 1;",
      "src/auth.ts": "function login() {}\nfunction login2() { login(); }",
      "src/unrelated.ts": "export const y = 2;"
    });
    const handle = await openRepository(repo.dir);

    const items = await selectContext(handle, "How does login work?", { budgetChars: 10_000 });
    const paths = items.map((i) => i.path);

    expect(paths).toContain("src/login-controller.ts");
    expect(paths).toContain("src/auth.ts");
    expect(paths).not.toContain("src/unrelated.ts");

    const authItem = items.find((i) => i.path === "src/auth.ts");
    expect(authItem?.reason).toMatch(/content matches "login"/);

    const controllerItem = items.find((i) => i.path === "src/login-controller.ts");
    expect(controllerItem?.reason).toMatch(/filename matches "login"/);
  });

  it("returns no context when the question has no meaningful keywords", async () => {
    repo = await createFixtureRepo({ "README.md": "hello" });
    const handle = await openRepository(repo.dir);
    const items = await selectContext(handle, "is it");
    expect(items).toEqual([]);
  });

  it("stays within the character budget", async () => {
    repo = await createFixtureRepo({
      "big1.txt": "keyword ".repeat(2000),
      "big2.txt": "keyword ".repeat(2000)
    });
    const handle = await openRepository(repo.dir);
    const items = await selectContext(handle, "keyword", { budgetChars: 500 });
    const totalChars = items.reduce((sum, i) => sum + i.content.length, 0);
    expect(totalChars).toBeLessThanOrEqual(500);
  });
});

describe("selectContext: hybrid (semantic) search", () => {
  let repo: FixtureRepo | undefined;
  let appDataDir: string | undefined;
  let db: FirebackDatabase | undefined;

  afterEach(async () => {
    db?.close();
    await repo?.cleanup();
    if (appDataDir) await fs.rm(appDataDir, { recursive: true, force: true });
    repo = undefined;
    db = undefined;
    appDataDir = undefined;
  });

  it("includes a semantic reason for a file matched only via embedding similarity", async () => {
    repo = await createFixtureRepo({
      "src/session.ts": "export function validateSession(token: string) {\n  return token.length > 0;\n}\n"
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-hybrid-select-"));
    db = await openDatabase(appDataDir);

    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);
    const project = upsertProject(db, handle.rootPath);

    const provider = createFakeEmbeddingProvider(["session", "token"]);
    const [vector] = await provider.embed("fake", ["validateSession token"]);
    const fileRows = db.prepare(`SELECT id FROM files WHERE relative_path = ?`).get("src/session.ts") as { id: number };
    replaceEmbeddingsForFile(db, fileRows.id, [
      {
        chunkStartLine: 1,
        chunkEndLine: 3,
        chunkKind: "symbol",
        chunkLabel: "function validateSession",
        contentHash: "c1",
        model: "fake",
        vector: vector!
      }
    ]);

    const items = await selectContext(handle, "How is the session token validated?", {
      budgetChars: 10_000,
      semantic: { db, projectId: project.id, embeddingProvider: provider, embeddingModel: "fake" }
    });

    const item = items.find((i) => i.path === "src/session.ts");
    expect(item?.reason).toMatch(/semantically similar/);
  });

  it("falls back to keyword-only results when the embedding provider fails", async () => {
    repo = await createFixtureRepo({
      "src/login-controller.ts": "export const x = 1;"
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-hybrid-select-fallback-"));
    db = await openDatabase(appDataDir);

    const handle = await openRepository(repo.dir);
    await indexRepository(db, handle);
    const project = upsertProject(db, handle.rootPath);

    // Seed at least one stored embedding (with a working provider) so selectContext's semantic path
    // actually reaches the point of embedding the *question* - only that call fails below.
    const workingProvider = createFakeEmbeddingProvider(["login"]);
    const [vector] = await workingProvider.embed("fake", ["export const x = 1;"]);
    const fileRow = db.prepare(`SELECT id FROM files WHERE relative_path = ?`).get("src/login-controller.ts") as {
      id: number;
    };
    replaceEmbeddingsForFile(db, fileRow.id, [
      {
        chunkStartLine: 1,
        chunkEndLine: 1,
        chunkKind: "whole_file",
        chunkLabel: "",
        contentHash: "c1",
        model: "fake",
        vector: vector!
      }
    ]);

    const failingProvider = { embed: vi.fn().mockRejectedValue(new Error("model not reachable")) };
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const items = await selectContext(handle, "How does login work?", {
      budgetChars: 10_000,
      semantic: { db, projectId: project.id, embeddingProvider: failingProvider, embeddingModel: "fake" }
    });

    expect(items.find((i) => i.path === "src/login-controller.ts")).toBeDefined();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
