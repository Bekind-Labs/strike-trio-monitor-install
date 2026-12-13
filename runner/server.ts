// The runner's HTTP side (#200039282): createRunnerServer routes each request — the guards first
// (request-guards.ts), then /api/* presses (api-handlers.ts), the setup page and its forms, the /open links, and the
// built panel app.
import type { SetupCheck } from "./first-check.ts";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { PermissionDecision } from "../src/monitor/types.ts";
import type { ActionResponse, MacKey, MacKeyGesture, StateMessage } from "../src/monitor/wire.ts";
import { handleAccept, handleAction, handleMacKey, handlePermission, handleQuestion, handleReject } from "./api-handlers.ts";
import { bearerOf, fromSelf, hasToken, readBody, refuseStranger, send, sendJson } from "./request-guards.ts";
import { CONTENT_TYPES, serveApp } from "./serve-app.ts";
import { describeSetupStatus, renderSetupPage } from "./setup-page.ts";
import type { NotOnPanel } from "./panel-projects.ts";
import { projectAnchor, type SetupProject } from "./setup/projects.ts";
import { renderTakeOffAsk } from "./setup/not-on-panel.ts";
import { renderKeyMinted, renderPanelRemoved } from "./setup/remote-section.ts";
import type { ProjectFilesStatus } from "./files-version.ts";
import type { UpdateStatus } from "./updater.ts";
import type { RemoteAccess, RemoteStatus } from "./remote-access.ts";
import type { R1Tailnet } from "./r1-sign-in.ts";

export type AdbState = "no-adb" | "none" | "unauthorized" | "device";
export type PairingState = "waiting" | "sent" | "paired";
// One panel on the cable (#200039962): an R1 is known from its vendor properties; any other device by its model, read once
// it has allowed this Mac — one that has not cannot be read, so it has no model.
// tailscale: on an R1, why Tailscale could not be set up on it over the cable (#200040226); absent when it was, or not yet.
// tailnet: on an R1 with Tailscale set up, whether it is signed in and where (#200040227); absent: not read yet.
// signIn: why the last press of its sign-in button did not work (#200040227); absent once one did.
// appTooOld: an R1 whose panel app came before claims, while remote access is open (#200040229).
export type PanelOnCable = { serial: string; adb: "device" | "unauthorized"; r1: boolean; model: string | null; tailscale?: string; tailnet?: R1Tailnet; signIn?: string; appTooOld?: true };
// A panel on the cable that was locked on the last look, and whether the panel app is on it (#200039964).
export type LockedPanel = { serial: string; app: boolean };
// update is null when the runner was started by hand, not by its LaunchAgent: it then never updates itself.
// r1App: why the R1 panel app could not be installed on a plugged-in R1 (#200039770), or null.
// projectFiles: each registered project's monitor files against what this runner needs (#200039761); absent: none read.
// projects: each registered project with its theme and its Devs, stopped or holding a sentence (#200039961); absent: none read.
// panels: every panel on the cable, in adb's order (#200039962); absent: none read.
// locked: the panels on the cable that are locked (#200039964); absent: none read.
// onboarded: a panel has used the key once on this Mac, so the everyday page is shown from then on (#200039964).
// remote: whether a panel off the cable can reach this Mac (remote-access.ts, #200040228); absent: not looked yet.
// ask: the project has something in progress, named, and the page asks once before taking it off.
export type TakeOff = { result: "off" } | { result: "ask"; inProgress: string[] } | { result: "unknown" };
export type SetupStatus = { remote?: RemoteStatus; adb: AdbState; pairing: PairingState; r1App: string | null; commit: string; update: UpdateStatus | null; projectFiles?: ProjectFilesStatus[]; projects?: SetupProject[]; notOnPanel?: NotOnPanel[]; panels?: PanelOnCable[]; locked?: LockedPanel[]; onboarded?: boolean; check?: SetupCheck };

export type RunnerServerOptions = {
  distDir: string;
  token: () => string;
  stateMessage: () => StateMessage;
  setupStatus: () => SetupStatus;
  rePair: () => void;
  // Signs this R1 on the cable in to Tailscale, opening its sign-in in the Mac's browser (adb-watch.ts, #200040227).
  signInR1: (serial: string) => Promise<void>;
  // Saves the branch to follow; false when the name is refused.
  setBranch: (branch: string) => boolean;
  // Saves the theme the PM picked for this project on the setup page (#200039759); false when another project uses it.
  setTheme: (product: string, theme: string) => boolean;
  // TAKE OFF and PUT ON on the setup page (#200040235): a project named by product, from the runner's own lists only.
  panelProjects: { takeOff: (product: string, confirmed: boolean) => TakeOff; putOn: (product: string) => boolean };
  phoneUsedToken: () => void;
  // Runs the next action pending under this id (run-action.ts, #200039291).
  runAction: (id: string, reviewSha?: string) => Promise<ActionResponse>;
  // Answers the permission prompt with this stop id (stop-answers.ts, #200039300).
  answerPermission: (id: string, decision: PermissionDecision) => ActionResponse;
  // Picks an option in the question with this stop id (stop-answers.ts, #200039396).
  answerQuestion: (id: string, option: number) => ActionResponse;
  // Records that this push's preview was opened and gives its address, or null when the Mac knows none (preview-opens.ts, #200039579).
  openPreview: (product: string, dev: string, commit: string, page?: string) => string | null;
  // Records that this merge's acceptance was opened and gives the project's acceptance address, or null when the Mac knows none (acceptance-opens.ts, #200039654).
  openAcceptance: (product: string, dev: string, commit: string) => string | null;
  // Accepts this Dev's delivered story whose acceptance was opened, and records it for the PM session (panel-accept.ts, #200039656).
  // report: a report-only Chore's message id (#200039700).
  acceptStory: (product: string, dev: string, story: number, report?: string) => Promise<ActionResponse>;
  // Rejects this Dev's delivered story whose acceptance was opened, then runs its ready; ready-guard decides (panel-reject.ts, #200039728).
  rejectStory: (product: string, dev: string, story: number) => Promise<ActionResponse>;
  // Brings one of the four Mac keys' apps to the front of the Mac (mac-keys.ts, #200039686).
  bringForward: (key: MacKey, gesture?: MacKeyGesture) => Promise<ActionResponse>;
  // Sends the connection check to this project's Dev from the setup page's SEND A TEST (dev-sentences.ts, #200039963).
  sendTest: (product: string, dev: string) => Promise<ActionResponse>;
  // Leaves the first-time check's result for the everyday page (first-check.ts, #200039758).
  openEveryday: () => void;
  // Turns remote access on from the setup page; it opens only when Tailscale allows (remote-access.ts, #200040228).
  turnOnRemote: () => Promise<void>;
  // A new panel key's link, shown once, or null while remote access is not open (#200040228).
  mintPanelKey: () => string | null;
  // Turns remote access off, and removes one remote panel's key by its id (remote-access.ts, #200040230).
  // setPin and unlock: the PIN for remote merge, Accept and Reject, and UNLOCK / RESET on a panel's line (#200040231).
  remotePanels: Pick<RemoteAccess, "turnOff" | "remove" | "setPin" | "unlock">;
  // A panel's own key, which an R1 paired for remote use brings on the cable too, in place of the token (#200040229).
  knowsPanelKey?: (key: string) => boolean;
};

// GET /open/<product>/<dev>/<commit> (#200039579) and /open-acceptance/<product>/<dev>/<commit> (#200039654): no
// token — the Mac's browser opens them from the PM session's link, the phone from its own. They record the opening
// and run nothing; the address they send to comes only from the runner's config.
// page: where on the preview (#200039666) or acceptance (#200039691), for the Mac to resolve on the address it knows.
type Open = (product: string, dev: string, commit: string, page?: string) => string | null;
// Only a browser opening the link as a page counts (#200039699): an <img> or fetch on another site loads it as something
// else, and would otherwise unlock "PR해" or ACCEPT with nobody looking.
function openSite(req: http.IncomingMessage, pathname: string, page: string | null, res: http.ServerResponse, open: Open, unknown: string) {
  if (req.headers["sec-fetch-dest"] !== "document") return send(res, 403, "Open this link as a page.");
  const parts = pathname.split("/").slice(2);
  const [product, dev, commit] = parts;
  const known = parts.length === 3 && parts.every(Boolean);
  const url = !known ? null : page === null ? open(product, dev, commit) : open(product, dev, commit, page);
  if (url === null) return send(res, 404, unknown);
  res.writeHead(302, { location: url, "cache-control": "no-store" });
  res.end();
}

export function createRunnerServer(options: RunnerServerOptions): http.Server {
  const server = http.createServer(async (req, res) => {
    const port = (server.address() as AddressInfo).port;
    const self = `localhost:${port}`;
    if (refuseStranger(req, res, self)) return;

    const { pathname, searchParams } = new URL(req.url ?? "/", `http://${self}`);
    if (pathname.startsWith("/api/")) {
      if (!hasToken(req, options.token()) && !options.knowsPanelKey?.(bearerOf(req))) return sendJson(res, 401, { ok: false, error: "not-paired" });
      options.phoneUsedToken();
      if (pathname === "/api/state" && req.method === "GET") return sendJson(res, 200, options.stateMessage());
      if (pathname === "/api/actions" && req.method === "POST") return handleAction(req, res, options.runAction);
      if (pathname === "/api/permission" && req.method === "POST") return handlePermission(req, res, options.answerPermission);
      if (pathname === "/api/question" && req.method === "POST") return handleQuestion(req, res, options.answerQuestion);
      if (pathname === "/api/accept" && req.method === "POST") return handleAccept(req, res, options.acceptStory);
      if (pathname === "/api/reject" && req.method === "POST") return handleReject(req, res, options.rejectStory);
      if (pathname === "/api/mac-key" && req.method === "POST") return handleMacKey(req, res, options.bringForward);
      return sendJson(res, 404, { ok: false, error: "bad-request" });
    }
    // Only the setup page's own forms may change the runner (#200039699).
    if (pathname.startsWith("/setup/") && req.method === "POST" && !fromSelf(req, self)) return send(res, 403, "Forbidden");
    if (pathname === "/setup/re-pair" && req.method === "POST") {
      options.rePair();
      res.writeHead(303, { location: "/setup" });
      return res.end();
    }
    // The R1's line says whether it worked (#200040227); the sign-in itself goes on in the Mac's browser.
    if (pathname === "/setup/r1-sign-in" && req.method === "POST") {
      await options.signInR1(new URLSearchParams((await readBody(req)) ?? "").get("serial") ?? "");
      res.writeHead(303, { location: "/setup" });
      return res.end();
    }
    // The check's result stays until the PM moves on; the page then shows the everyday page (#200039758).
    if (pathname === "/setup/everyday" && req.method === "POST") {
      options.openEveryday();
      res.writeHead(303, { location: "/setup" });
      return res.end();
    }
    if (pathname === "/setup/branch" && req.method === "POST") {
      const branch = new URLSearchParams((await readBody(req)) ?? "").get("branch")?.trim() ?? "";
      if (!options.setBranch(branch)) return send(res, 400, "Not a branch name: use letters, digits and . _ / - only.");
      res.writeHead(303, { location: "/setup" });
      return res.end();
    }
    if (pathname === "/setup/theme" && req.method === "POST") {
      const form = new URLSearchParams((await readBody(req)) ?? "");
      const product = form.get("product") ?? "";
      if (!options.setTheme(product, form.get("theme") ?? "")) return send(res, 400, "Another project uses that theme: pick one no other project uses.");
      res.writeHead(303, { location: `/setup#${projectAnchor(product)}` });
      return res.end();
    }
    // TAKE OFF (#200040235): a project at work is asked about once, naming what is in progress; TAKE OFF ANYWAY confirms.
    if (pathname === "/setup/project-off" && req.method === "POST") {
      const form = new URLSearchParams((await readBody(req)) ?? "");
      const product = form.get("product") ?? "";
      const taken = options.panelProjects.takeOff(product, form.get("confirmed") === "yes");
      if (taken.result === "unknown") return send(res, 400, "No project on the panel has that name.");
      if (taken.result === "ask") return send(res, 200, renderTakeOffAsk(product, taken.inProgress), CONTENT_TYPES[".html"]);
      res.writeHead(303, { location: "/setup#not-on-panel" });
      return res.end();
    }
    // PUT ON: only a project in the runner's own lists, by name — never a folder the page sends.
    if (pathname === "/setup/project-on" && req.method === "POST") {
      const product = new URLSearchParams((await readBody(req)) ?? "").get("product") ?? "";
      if (!options.panelProjects.putOn(product)) return send(res, 400, "That project is not one the runner can put on the panel.");
      res.writeHead(303, { location: `/setup#${projectAnchor(product)}` });
      return res.end();
    }
    // Remote access (#200040228): the page comes back to its REMOTE section, which says whether it opened and why not.
    if (pathname === "/setup/remote" && req.method === "POST") {
      await options.turnOnRemote();
      res.writeHead(303, { location: "/setup#remote" });
      return res.end();
    }
    // The key's link is in this answer only, never in a page that is kept or reloaded.
    if (pathname === "/setup/remote-key" && req.method === "POST") {
      const link = options.mintPanelKey();
      if (link !== null) return send(res, 200, renderKeyMinted(link), CONTENT_TYPES[".html"]);
      res.writeHead(303, { location: "/setup#remote" });
      return res.end();
    }
    // Turning off and REMOVE (#200040230): REMOVE answers with what is left to do in the Tailscale admin.
    if (pathname === "/setup/remote-off" && req.method === "POST") {
      await options.remotePanels.turnOff();
      res.writeHead(303, { location: "/setup#remote" });
      return res.end();
    }
    if (pathname === "/setup/remote-remove" && req.method === "POST") {
      const removed = options.remotePanels.remove(new URLSearchParams((await readBody(req)) ?? "").get("id") ?? "");
      if (removed !== null) return send(res, 200, renderPanelRemoved(removed.name), CONTENT_TYPES[".html"]);
      res.writeHead(303, { location: "/setup#remote" });
      return res.end();
    }
    // The PIN (#200040231): only four digits are taken; the page never shows it again.
    if (pathname === "/setup/remote-pin" && req.method === "POST") {
      if (!options.remotePanels.setPin(new URLSearchParams((await readBody(req)) ?? "").get("pin") ?? "")) return send(res, 400, "The PIN is four digits: 0–9 only.");
      res.writeHead(303, { location: "/setup#remote" });
      return res.end();
    }
    // UNLOCK and RESET on a remote panel's line: until it sits untouched again.
    if (pathname === "/setup/remote-unlock" && req.method === "POST") {
      if (!options.remotePanels.unlock(new URLSearchParams((await readBody(req)) ?? "").get("id") ?? "")) return send(res, 400, "No remote panel has that id.");
      res.writeHead(303, { location: "/setup#remote" });
      return res.end();
    }
    // The Dev's row says what the check found, so the page comes back either way (#200039963).
    if (pathname === "/setup/send-test" && req.method === "POST") {
      const form = new URLSearchParams((await readBody(req)) ?? "");
      await options.sendTest(form.get("product") ?? "", form.get("dev") ?? "");
      res.writeHead(303, { location: "/setup" });
      return res.end();
    }
    if (req.method !== "GET") return send(res, 405, "Method not allowed");
    if (pathname.startsWith("/open/")) return openSite(req, pathname, searchParams.get("page"), res, options.openPreview, "Preview unknown");
    if (pathname.startsWith("/open-acceptance/")) return openSite(req, pathname, searchParams.get("page"), res, options.openAcceptance, "Acceptance unknown");
    if (pathname === "/setup") return send(res, 200, renderSetupPage(options.setupStatus()), CONTENT_TYPES[".html"]);
    if (pathname === "/setup/status") {
      const status = options.setupStatus();
      return sendJson(res, 200, { ...status, message: describeSetupStatus(status) });
    }
    return serveApp(options.distDir, pathname, res);
  });
  return server;
}
