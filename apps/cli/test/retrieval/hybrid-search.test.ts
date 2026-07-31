import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { replaceEmbeddingsForFile } from "../../src/database/embeddings.js";
import { upsertFileRow } from "../../src/database/files.js";
import { upsertProject } from "../../src/database/projects.js";
import { reciprocalRankFusion, semanticSearch } from "../../src/retrieval/hybrid-search.js";
import { createFakeEmbeddingProvider } from "../helpers/fake-embedding-provider.js";

describe("reciprocalRankFusion", () => {
  it("scores an item ranked in both lists higher than one ranked in only one", () => {
    const scores = reciprocalRankFusion([
      ["a.ts", "b.ts", "c.ts"],
      ["b.ts", "a.ts"]
    ]);
    expect(scores.get("b.ts")!).toBeGreaterThan(scores.get("c.ts")!);
    expect(scores.get("a.ts")!).toBeGreaterThan(scores.get("c.ts")!);
  });

  it("gives a higher score to a top rank than a low rank within the same list", () => {
    const scores = reciprocalRankFusion([["a.ts", "b.ts", "c.ts"]]);
    expect(scores.get("a.ts")!).toBeGreaterThan(scores.get("b.ts")!);
    expect(scores.get("b.ts")!).toBeGreaterThan(scores.get("c.ts")!);
  });

  it("returns an empty map for empty rankings", () => {
    expect(reciprocalRankFusion([[], []]).size).toBe(0);
  });
});

describe("semanticSearch", () => {
  let tmpDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-hybrid-search-test-"));
    db = await openDatabase(tmpDir);
  });

  afterEach(async () => {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("ranks the file whose chunk shares vocabulary with the question highest", async () => {
    const provider = createFakeEmbeddingProvider(["login", "session", "payment", "invoice"]);
    const project = upsertProject(db, "C:\\Projects\\ChromiTap");

    const authFile = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/auth.ts",
      language: "typescript",
      contentHash: "h1",
      sizeBytes: 1,
      modifiedAt: 1
    });
    const billingFile = upsertFileRow(db, {
      projectId: project.id,
      relativePath: "src/billing.ts",
      language: "typescript",
      contentHash: "h2",
      sizeBytes: 1,
      modifiedAt: 1
    });

    const [authVector] = await provider.embed("fake", ["function login handles session validation"]);
    const [billingVector] = await provider.embed("fake", ["function charge handles payment invoice"]);

    replaceEmbeddingsForFile(db, authFile.id, [
      {
        chunkStartLine: 1,
        chunkEndLine: 3,
        chunkKind: "symbol",
        chunkLabel: "function login",
        contentHash: "c1",
        model: "fake",
        vector: authVector!
      }
    ]);
    replaceEmbeddingsForFile(db, billingFile.id, [
      {
        chunkStartLine: 1,
        chunkEndLine: 3,
        chunkKind: "symbol",
        chunkLabel: "function charge",
        contentHash: "c2",
        model: "fake",
        vector: billingVector!
      }
    ]);

    const results = await semanticSearch(db, project.id, provider, "fake", "how does login and session work?");
    expect(results[0]?.relativePath).toBe("src/auth.ts");
    expect(results[0]!.similarity).toBeGreaterThan(results[1]?.similarity ?? 0);
  });

  it("returns an empty array when no embeddings exist for the project/model", async () => {
    const provider = createFakeEmbeddingProvider(["login"]);
    const project = upsertProject(db, "C:\\Projects\\Empty");
    const results = await semanticSearch(db, project.id, provider, "fake", "login");
    expect(results).toEqual([]);
  });
});
