import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { currentCommit } from "./scripts/write-version.mjs";

export default defineConfig({
  plugins: [react()],
  // The commit the page is built from — the one version.txt names — so an open panel can tell it is behind the
  // runner and reload (#200039661, src/monitor/follow-runner.ts).
  define: { "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(currentCommit()) },
  test: {
    environment: "node",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "runner/**/*.test.ts", "commands/**/*.test.ts", "r1-app/**/*.test.ts"],
    sequence: { shuffle: true },
  },
});
