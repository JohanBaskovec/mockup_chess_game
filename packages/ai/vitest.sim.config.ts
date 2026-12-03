import { defineConfig } from "vitest/config";

/** Self-play simulations (`pnpm simulate`): slow, not part of `pnpm test`. */
export default defineConfig({
  test: {
    // Relative to the repository root, where `pnpm simulate` runs.
    root: "packages/ai",
    include: ["sim/**/*.sim.ts"],
    testTimeout: 60 * 60 * 1000,
  },
});
