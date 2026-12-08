import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The orchestrator's mocked-stream tests hover just under 5s; on a loaded machine they cross
    // vitest's default and fail intermittently. Give them headroom.
    testTimeout: 15_000,
    // The critics are three model calls per deliverable. The mocked-API tests here assert on the requests they
    // scripted, so the critics are off unless a test turns them on (tests/critique.test.ts injects its own client).
    setupFiles: ["./tests/setup.ts"],
  },
});
