import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { countEmbeddingsForProject } from "../../src/database/embeddings.js";
import { getProjectByRootPath } from "../../src/database/projects.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { embedRepository } from "../../src/retrieval/embed-repository.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";
import { createFakeEmbeddingProvider } from "../helpers/fake-embedding-provider.js";

describe("embedRepository", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let db: FirebackDatabase;
  const provider = createFakeEmbeddingProvider(["login", "session", "billing"]);

  beforeEach(async () => {
    repo = await createFixtureRepo({
      "src/auth.ts": "export function login(user: string) {\n  return user;\n}\n",
      "README.md": "# demo\n"
    });
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-embed-appdata-"));
    db = await openDatabase(appDataDir);
  });

  afterEach(async () => {
    db.close();
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it("indexes (if needed) then embeds every eligible file's chunks", async () => {
    const handle = await openRepository(repo.dir);
    const summary = await embedRepository(db, handle, provider, { embeddingModel: "fake" });

    expect(summary.filesConsidered).toBe(2);
    expect(summary.filesEmbedded).toBe(2);
    expect(summary.filesSkippedUnchanged).toBe(0);
    expect(summary.chunksEmbedded).toBeGreaterThan(0);

    const project = getProjectByRootPath(db, handle.rootPath);
    expect(countEmbeddingsForProject(db, project!.id)).toBe(summary.chunksEmbedded);
  });

  it("skips files whose embedded_content_hash already matches on the next run", async () => {
    const handle = await openRepository(repo.dir);
    await embedRepository(db, handle, provider, { embeddingModel: "fake" });

    const summary = await embedRepository(db, handle, provider, { embeddingModel: "fake" });
    expect(summary.filesEmbedded).toBe(0);
    expect(summary.filesSkippedUnchanged).toBe(2);
  });

  it("re-embeds a file after its content changes", async () => {
    const handle = await openRepository(repo.dir);
    await embedRepository(db, handle, provider, { embeddingModel: "fake" });

    const filePath = path.join(repo.dir, "src/auth.ts");
    await fs.writeFile(
      filePath,
      "export function login(user: string) {\n  return user;\n}\nexport function logout() {}\n",
      "utf8"
    );
    const future = new Date(Date.now() + 60_000);
    await fs.utimes(filePath, future, future);

    const summary = await embedRepository(db, handle, provider, { embeddingModel: "fake" });
    expect(summary.filesEmbedded).toBe(1);
    expect(summary.filesSkippedUnchanged).toBe(1);
  });

  it("force re-embeds every file even when unchanged", async () => {
    const handle = await openRepository(repo.dir);
    await embedRepository(db, handle, provider, { embeddingModel: "fake" });

    const summary = await embedRepository(db, handle, provider, { embeddingModel: "fake", force: true });
    expect(summary.filesEmbedded).toBe(2);
    expect(summary.filesSkippedUnchanged).toBe(0);
  });
});
