import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The orchestrator's mocked-stream tests hover just under 5s; on a loaded machine they cross
    // vitest's default and fail intermittently. Give them headroom.
    testTimeout: 15_000,
  },
});
