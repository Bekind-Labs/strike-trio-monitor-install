// The Mac's setup page on a Dev's preview and on acceptance is drawn from these (#200040115): demo data only, the same
// kind as demo-source.ts — invented products, folders, Devs, commits and panels; no runner address, token or real name.
// scripts/write-setup-demo.ts writes each into dist/ at its path at build time.
import type { SetupStatus } from "../../runner/server.ts";
import type { SetupProject } from "../../runner/setup/projects.ts";

export type DemoSetupPage = { path: string; status: SetupStatus };

const MINUTE = 60_000;
const RUNNER_COMMIT = "5e7a1c0d2b4f6a8c9e1d3b5f7a9c0e2d4b6f8a1c";
const WAITING_COMMIT = "9b2e4d6f8a0c1e3b5d7f9a2c4e6b8d0f1a3c5e7b";

// Each project with its two Devs, the last sentence having reached each a few minutes ago.
const project = (product: string, theme: SetupProject["theme"], devs: [string, number][]): SetupProject => ({
  product,
  folder: product.toLowerCase(),
  theme,
  devs: devs.map(([name, minutes]) => ({ name, stopped: false, holding: 0, sentence: { result: "reached", ago: minutes * MINUTE } })),
});

const EVERYDAY: SetupStatus = {
  adb: "device",
  pairing: "paired",
  r1App: null,
  commit: RUNNER_COMMIT,
  update: { branch: "main", failure: null, problem: null, held: null },
  onboarded: true,
  panels: [
    { serial: "demo-r1", adb: "device", r1: true, model: null, tailnet: { state: "signed-in", name: "demo-r1.tail0000.ts.net", expires: "2027-06-11T12:00:00Z", expiresSoon: false } },
    { serial: "demo-flip", adb: "device", r1: false, model: "SM-F731N" },
  ],
  projects: [
    project("APP-A", "sorbet", [["ada", 2], ["bo", 5]]),
    project("APP-B", "mint", [["cy", 1], ["dex", 8]]),
    project("APP-C", "volt", [["eve", 3], ["jo", 12]]),
  ],
  projectFiles: [
    { product: "APP-A", status: "current" },
    { product: "APP-B", status: "current" },
    { product: "APP-C", status: "current" },
  ],
  // Not on the panel (#200040235): one project taken off, one panel-ready folder found, one older folder found.
  notOnPanel: [
    { product: "APP-D", folder: "app-d", canPutOn: true },
    { product: "APP-E", folder: "app-e", canPutOn: true },
    { product: "APP-F", folder: "app-f", canPutOn: false },
  ],
};

// The project as it is, with this Dev stopped if it is this project's.
const stopping = (product: string, dev: string) => (project: SetupProject): SetupProject =>
  project.product !== product ? project : { ...project, devs: project.devs.map((d) => (d.name === dev ? { ...d, stopped: true } : d)) };

// The everyday page with things to know: an update waits on APP-A's bo, who stopped; APP-B's monitor files are out of
// date and APP-C's version cannot be told.
const NOTICES: SetupStatus = {
  ...EVERYDAY,
  update: { branch: "main", failure: null, problem: null, held: WAITING_COMMIT },
  projects: EVERYDAY.projects?.map(stopping("APP-A", "bo")),
  projectFiles: [
    { product: "APP-A", status: "current" },
    { product: "APP-B", status: "out-of-date" },
    { product: "APP-C", status: "unknown" },
  ],
};

// The everyday page with the R1's Tailscale not signed in yet: the step "Sign the R1 in to Tailscale" (#200040227).
const R1_SIGN_IN: SetupStatus = {
  ...EVERYDAY,
  panels: EVERYDAY.panels?.map((panel) => (panel.r1 ? { ...panel, tailnet: { state: "signed-out" } } : panel)),
};

// Remote access on, as the REMOTE section draws it (#200040231): an invented tailnet address and login only.
const REMOTE_ON = { state: "on", address: "https://demo-mac.tail0000.ts.net", ip: "100.64.0.1", login: "pm@example.com" } as const;
const remotePanel = (id: string, name: string, seenMinutes: number, remote: boolean, lock: "open" | "locked" | "blocked") =>
  ({ id, serial: null, name, tailnetName: `${name.toLowerCase().replace(/\W+/g, "-")}.tail0000.ts.net`, seenAgo: seenMinutes * MINUTE, remote, lock });

// Remote access on with no PIN set yet: SET A PIN (#200040231).
const REMOTE_PIN: SetupStatus = { ...EVERYDAY, remote: { ...REMOTE_ON, pinSet: false, panels: [remotePanel("0123456789abcdef", "Rabbit R1 · desk", 0, true, "open")] } };

// The PIN set, one R1 off the cable locked after sitting untouched, one blocked after five wrong PINs (#200040231).
const REMOTE_LOCKED: SetupStatus = {
  ...EVERYDAY,
  remote: { ...REMOTE_ON, pinSet: true, panels: [remotePanel("0123456789abcdef", "Rabbit R1 · desk", 0.4, true, "locked"), remotePanel("fedcba9876543210", "Rabbit R1 · bag", 40, false, "blocked")] },
};

export const DEMO_SETUP_PAGES: DemoSetupPage[] = [
  { path: "setup", status: EVERYDAY },
  { path: "setup/notices", status: NOTICES },
  { path: "setup/r1-sign-in", status: R1_SIGN_IN },
  { path: "setup/remote-pin", status: REMOTE_PIN },
  { path: "setup/remote-locked", status: REMOTE_LOCKED },
];
