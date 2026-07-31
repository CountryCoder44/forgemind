import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Not using Vitest's `globals: true` mode, so RTL's own auto-cleanup detection doesn't kick in -
// wire it explicitly so each test starts with a clean DOM instead of accumulating renders.
afterEach(() => {
  cleanup();
});

