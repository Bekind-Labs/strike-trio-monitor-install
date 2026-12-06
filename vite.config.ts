import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { spawnWorkers, splitTests } from "./scripts/test-projects.ts";
import { currentCommit } from "./scripts/write-version.mjs";

// Test files that start processes run after the rest, a few files and two cases at a time, so their process starts
// don't queue up past the 5 s timeout when everything runs at once (#200039772, scripts/test-projects.ts).
const { spawning, plain } = splitTests(import.meta.dirname, ["src", "scripts", "runner", "commands", "r1-app"]);

export default defineConfig({
  plugins: [react()],
  // The commit the page is built from — the one version.txt names — so an open panel can tell it is behind the
  // runner and reload (#200039661, src/monitor/follow-runner.ts).
  define: { "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(currentCommit()) },
  test: {
    environment: "node",
    setupFiles: ["./src/test-setup.ts"],
    sequence: { shuffle: true },
    projects: [
      { extends: true, test: { name: "plain", include: plain, sequence: { groupOrder: 0 } } },
      {
        extends: true,
        test: { name: "spawning", include: spawning, sequence: { groupOrder: 1 }, maxWorkers: spawnWorkers(availableParallelism()), maxConcurrency: 2 },
      },
    ],
  },
});
