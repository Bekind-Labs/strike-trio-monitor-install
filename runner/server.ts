// The runner's HTTP side (#200039282): createRunnerServer routes each request — the guards first
// (request-guards.ts), then /api/* presses (api-handlers.ts), the setup page and its forms, the /open links, and the
// built panel app.
import { readFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";
import type { PermissionDecision } from "../src/monitor/types.ts";
import type { ActionResponse, MacKey, MacKeyGesture, StateMessage } from "../src/monitor/wire.ts";
import { handleAccept, handleAction, handleMacKey, handlePermission, handleQuestion, handleReject } from "./api-handlers.ts";
import { fromSelf, hasToken, readBody, refuseStranger, send, sendJson } from "./request-guards.ts";
import { describeSetupStatus, renderSetupPage } from "./setup-page.ts";
import type { UpdateStatus } from "./updater.ts";

export type AdbState = "no-adb" | "none" | "unauthorized" | "device";
export type PairingState = "waiting" | "sent" | "paired";
// update is null when the runner was started by hand, not by its LaunchAgent: it then never updates itself.
// r1App: why the R1 panel app could not be installed on a plugged-in R1 (#200039770), or null.
export type SetupStatus = { adb: AdbState; pairing: PairingState; r1App: string | null; commit: string; update: UpdateStatus | null };

export type RunnerServerOptions = {
  distDir: string;
  token: () => string;
  stateMessage: () => StateMessage;
  setupStatus: () => SetupStatus;
  rePair: () => void;
  // Saves the branch to follow; false when the name is refused.
  setBranch: (branch: string) => boolean;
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
};

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

async function serveApp(distDir: string, pathname: string, res: http.ServerResponse) {
  const root = normalize(distDir + sep);
  try {
    const wanted = normalize(join(root, decodeURIComponent(pathname)));
    const file = wanted.startsWith(root) && extname(wanted) ? wanted : join(root, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(body);
  } catch {
    send(res, 404, "Not found");
  }
}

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
      if (!hasToken(req, options.token())) return sendJson(res, 401, { ok: false, error: "not-paired" });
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
    if (pathname === "/setup/branch" && req.method === "POST") {
      const branch = new URLSearchParams((await readBody(req)) ?? "").get("branch")?.trim() ?? "";
      if (!options.setBranch(branch)) return send(res, 400, "Not a branch name: use letters, digits and . _ / - only.");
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
