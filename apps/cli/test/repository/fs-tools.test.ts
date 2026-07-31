import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { BinaryFileError, FileTooLargeError } from "../../src/repository/errors.js";
import { listDirectory } from "../../src/repository/list-directory.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { readRepositoryFile } from "../../src/repository/read-file.js";
import { getRepositoryMap } from "../../src/repository/repository-map.js";
import { searchText } from "../../src/repository/search-text.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

describe("listDirectory", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("lists files and directories at a given path, sorted by name", async () => {
    repo = await createFixtureRepo({
      "b.txt": "b",
      "a.txt": "a",
      "src/index.ts": "x"
    });
    const handle = await openRepository(repo.dir);
    const entries = await listDirectory(handle);
    expect(entries.map((e) => e.name)).toEqual(["a.txt", "b.txt", "src"]);
    expect(entries.find((e) => e.name === "src")?.type).toBe("directory");
  });
});

describe("readRepositoryFile", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("rejects binary files", async () => {
    repo = await createFixtureRepo({ "README.md": "hello" });
    await fs.writeFile(path.join(repo.dir, "image.bin"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]));
    const handle = await openRepository(repo.dir);
    await expect(readRepositoryFile(handle, "image.bin")).rejects.toThrow(BinaryFileError);
  });

  it("rejects files larger than the configured limit", async () => {
    repo = await createFixtureRepo({ "big.txt": "x".repeat(1000) });
    const handle = await openRepository(repo.dir);
    await expect(readRepositoryFile(handle, "big.txt", { maxBytes: 10 })).rejects.toThrow(FileTooLargeError);
  });

  it("reads a normal text file and reports line count", async () => {
    repo = await createFixtureRepo({ "notes.txt": "line1\nline2\nline3" });
    const handle = await openRepository(repo.dir);
    const file = await readRepositoryFile(handle, "notes.txt");
    expect(file.content).toBe("line1\nline2\nline3");
    expect(file.lineCount).toBe(3);
  });
});

describe("searchText", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("finds case-insensitive matches with file path and line number", async () => {
    repo = await createFixtureRepo({
      "src/auth.ts": "export function login() {}\nexport function logout() {}",
      "src/other.ts": "export function unrelated() {}"
    });
    const handle = await openRepository(repo.dir);
    const result = await searchText(handle, "LOGIN");
    expect(result.matches).toEqual([{ relativePath: "src/auth.ts", lineNumber: 1, lineText: "export function login() {}" }]);
  });

  it("truncates once maxResults is reached", async () => {
    repo = await createFixtureRepo({
      "a.txt": "match\nmatch\nmatch",
      "b.txt": "match\nmatch\nmatch"
    });
    const handle = await openRepository(repo.dir);
    const result = await searchText(handle, "match", { maxResults: 2 });
    expect(result.matches).toHaveLength(2);
    expect(result.truncated).toBe(true);
  });
});

describe("getRepositoryMap", () => {
  let repo: FixtureRepo | undefined;
  afterEach(async () => {
    await repo?.cleanup();
    repo = undefined;
  });

  it("lists nested files and directories, excluding ignored paths", async () => {
    repo = await createFixtureRepo({
      "src/index.ts": "x",
      "src/lib/util.ts": "y",
      "node_modules/pkg/index.js": "z"
    });
    const handle = await openRepository(repo.dir);
    const map = await getRepositoryMap(handle);
    const paths = map.entries.map((e) => e.relativePath);
    expect(paths).toContain("src");
    expect(paths).toContain("src/index.ts");
    expect(paths).toContain("src/lib/util.ts");
    expect(paths).not.toContain("node_modules");
  });

  it("marks the map truncated once maxEntries is exceeded", async () => {
    repo = await createFixtureRepo({
      "a.txt": "1",
      "b.txt": "2",
      "c.txt": "3"
    });
    const handle = await openRepository(repo.dir);
    const map = await getRepositoryMap(handle, { maxEntries: 2 });
    expect(map.entries.length).toBeLessThanOrEqual(2);
    expect(map.truncated).toBe(true);
  });
});
