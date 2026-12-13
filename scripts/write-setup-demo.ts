// Writes the Mac's setup page, drawn from demo data, into <dir> for a Dev's preview and acceptance (#200040115):
// <dir>/setup/ is the everyday page, <dir>/setup/notices/ the page with things to know. Run after vite build, as
// node runs the runner's TypeScript directly: node scripts/write-setup-demo.ts dist
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderSetupPage } from "../runner/setup-page.ts";
import { DEMO_SETUP_PAGES } from "../src/monitor/demo-setup.ts";

export function writeSetupDemo(dir: string): string[] {
  return DEMO_SETUP_PAGES.map(({ path, status }) => {
    mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, path, "index.html"), renderSetupPage(status, { demo: true }));
    return `/${path}/`;
  });
}

const isMain = process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
if (isMain) process.stdout.write(`setup demo → ${writeSetupDemo(process.argv[2] ?? "dist").join(" ")}\n`);
