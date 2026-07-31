import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { selectContext } from "../../src/context/select-context.js";
import { openDatabase, type FirebackDatabase } from "../../src/database/connection.js";
import { getProjectByRootPath } from "../../src/database/projects.js";
import { openRepository } from "../../src/repository/open-repository.js";
import { embedRepository } from "../../src/retrieval/embed-repository.js";
import { createFakeEmbeddingProvider } from "../helpers/fake-embedding-provider.js";
import { createFixtureRepo, type FixtureRepo } from "../helpers/fixture-repo.js";

/**
 * Retrieval evaluation fixtures: a small multi-domain repo plus a labeled set of
 * (question -> expected top file) pairs. Uses a deterministic fake embedding provider rather than
 * a live Ollama model, per the project's testing requirements (no test may depend on a running
 * model). To sanity-check retrieval quality against a *real* embedding model, swap
 * `createFakeEmbeddingProvider(...)` below for a real `OllamaClient` pointed at an installed
 * embedding model (e.g. "nomic-embed-text") and rerun this file manually.
 */
const FIXTURE_FILES = {
  "src/auth/login.ts": [
    "export function login(username: string, password: string): boolean {",
    "  const session = createSession(username);",
    "  return validatePassword(password) && session.isValid;",
    "}",
    "",
    "function validatePassword(password: string): boolean {",
    "  return password.length >= 8;",
    "}"
  ].join("\n"),
  "src/billing/invoice.ts": [
    "export function chargeInvoice(customerId: string, amountCents: number): Invoice {",
    "  const payment = processPayment(customerId, amountCents);",
    "  return { customerId, amountCents, payment };",
    "}",
    "",
    "function processPayment(customerId: string, amountCents: number) {",
    "  return { status: 'charged', customerId, amountCents };",
    "}"
  ].join("\n"),
  "src/notifications/email.ts": [
    "export function sendWelcomeEmail(recipient: string): void {",
    "  const message = composeEmail(recipient);",
    "  deliver(message);",
    "}",
    "",
    "function composeEmail(recipient: string) {",
    "  return { to: recipient, subject: 'Welcome' };",
    "}",
    "",
    "function deliver(message: unknown): void {}"
  ].join("\n"),
  "README.md": "# Demo App\n\nA small multi-module demo app for retrieval evaluation.\n"
};

const VOCABULARY = [
  "login",
  "password",
  "session",
  "invoice",
  "payment",
  "charge",
  "customer",
  "email",
  "welcome",
  "deliver",
  "recipient"
];

const EVALUATION_CASES: { question: string; expectedTopFile: string }[] = [
  { question: "Where is the user's login and password validated?", expectedTopFile: "src/auth/login.ts" },
  { question: "How is a customer invoice charged and payment processed?", expectedTopFile: "src/billing/invoice.ts" },
  { question: "Where do we compose and deliver a welcome email to a recipient?", expectedTopFile: "src/notifications/email.ts" }
];

describe("retrieval evaluation fixtures", () => {
  let repo: FixtureRepo;
  let appDataDir: string;
  let db: FirebackDatabase;

  beforeEach(async () => {
    repo = await createFixtureRepo(FIXTURE_FILES);
    appDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "fireback-eval-fixtures-"));
    db = await openDatabase(appDataDir);

    const handle = await openRepository(repo.dir);
    const provider = createFakeEmbeddingProvider(VOCABULARY);
    await embedRepository(db, handle, provider, { embeddingModel: "fake" });
  });

  afterEach(async () => {
    db.close();
    await repo.cleanup();
    await fs.rm(appDataDir, { recursive: true, force: true });
  });

  it.each(EVALUATION_CASES)("ranks $expectedTopFile first for: $question", async ({ question, expectedTopFile }) => {
    const handle = await openRepository(repo.dir);
    const project = getProjectByRootPath(db, handle.rootPath)!;
    const provider = createFakeEmbeddingProvider(VOCABULARY);

    const items = await selectContext(handle, question, {
      budgetChars: 10_000,
      semantic: { db, projectId: project.id, embeddingProvider: provider, embeddingModel: "fake" }
    });

    expect(items[0]?.path).toBe(expectedTopFile);
  });
});
