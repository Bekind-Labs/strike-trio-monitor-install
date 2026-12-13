// The gateway for remote panels (#200040228, from spike #200040186). `tailscale serve` (inside the tailnet only, HTTPS)
// passes requests to it on 127.0.0.1:8790; the runner itself keeps listening on 127.0.0.1:8787 and never sees the tailnet.
//   - Only the Mac's own tailnet name is answered: a rebinding name, or a script on the Mac at localhost:8790, gets 421.
//   - The setup page and the /open links answer on the Mac only: 403, whatever key comes with them.
//   - /api/* needs a device key of the panel's own (device-keys.ts). The gateway trades it for the runner's pairing
//     token, so that token never leaves the Mac; without a known key the answer is 401 and nothing reaches the runner.
//     The runner then sees the request as the cable brings it: at localhost:<port>, with no Origin or Tailscale headers.
//   - Each known key's request says which panel came in and from which tailnet address (#200040230); REMOVE
//     deletes the key's hash, so the panel's next request gets 401.
//   - POST /api/claim (#200040229) is the one /api/* call without a key: an R1 trades the one-time code the runner
//     handed it over the cable for a key of its own. The answer holds only that key; nothing reaches the runner.
//   - The panel app itself comes from dist/ here, so loading the page touches nothing on the runner.
//   - Merge, Accept and Reject pass only when the panel's lock lets them (remote-lock.ts, #200040231): the gateway is
//     where a request is known to be remote, so the runner on the cable stays as it was. The PIN comes in the press's
//     body as "pin" and is taken off before it is passed on, so the runner's strict parsers and logs never see it.
//     Every other press counts as a touch, as does POST /api/touch, the panel's report of touch or wheel input.
import http from "node:http";
import type { DeviceKeys } from "./device-keys.ts";
import type { RemoteLock } from "./remote-lock.ts";
import { bearerOf, isJson, notFramed, parseJson, readBody, send, sendJson } from "./request-guards.ts";
import { serveApp } from "./serve-app.ts";
import { LOCK_ERROR_STATUS, PIN_FIELD, TOUCH_PATH } from "../src/monitor/wire.ts";

export const GATEWAY_PORT = 8790;

// lock: the PIN lock on merge, Accept and Reject; isMerge: whether a pending next action's id is a merge (#200040231).
export type GatewayOptions = { runnerPort: number; distDir: string; token: () => string; devices: DeviceKeys; tailnetName: () => string | null; seen?: (id: string, ip: string | null) => void; lock: RemoteLock; isMerge: (id: string) => boolean };

// Headers that say where the request came from, never passed on: the runner judges a request as it came off the cable.
const DROPPED = /^(host|origin|referer|authorization|cookie|forwarded|x-real-ip|x-forwarded-.*|tailscale-.*)$/;

const MAC_ONLY = (pathname: string) => pathname === "/setup" || pathname.startsWith("/setup/") || pathname.startsWith("/open/") || pathname.startsWith("/open-acceptance/");

// path: the one the gateway judged — never the raw request line, so the runner cannot read it differently.
// body: the press as the gateway rewrote it, in place of the request's own.
function passOn(req: http.IncomingMessage, res: http.ServerResponse, path: string, runnerPort: number, token: string, body?: string) {
  const headers: http.OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(req.headers)) if (!DROPPED.test(name)) headers[name] = value;
  headers.host = `localhost:${runnerPort}`;
  headers.authorization = `Bearer ${token}`;
  if (body !== undefined) {
    delete headers["transfer-encoding"];
    headers["content-length"] = String(Buffer.byteLength(body));
  }
  const upstream = http.request({ host: "127.0.0.1", port: runnerPort, method: req.method, path, headers }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) sendJson(res, 502, { ok: false, error: "unreachable" });
  });
  if (body === undefined) req.pipe(upstream);
  else upstream.end(body);
}

// The presses that may carry a PIN; /api/actions is guarded only when its id is a merge.
const GUARDED = new Set(["/api/accept", "/api/reject", "/api/actions"]);

type Press = { req: http.IncomingMessage; res: http.ServerResponse; pathname: string; path: string; id: string };
type Pass = (body?: string) => void;

// A press that may carry a PIN: the lock judges it when it is merge, Accept or Reject; any other counts as a touch.
async function guardedPress({ req, res, pathname, id }: Press, lock: RemoteLock, isMerge: (id: string) => boolean, pass: Pass) {
  const text = await readBody(req);
  const body = parseJson(text);
  const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  const pin = fields?.[PIN_FIELD];
  if (text === null || (pin !== undefined && typeof pin !== "string")) return sendJson(res, 400, { ok: false, error: "bad-request" });
  const guarded = pathname !== "/api/actions" || (typeof fields?.id === "string" && isMerge(fields.id));
  if (guarded) {
    const verdict = lock.judge(id, pin);
    if (!verdict.ok) return sendJson(res, LOCK_ERROR_STATUS[verdict.error], verdict);
  } else lock.touched(id);
  if (fields === null || !(PIN_FIELD in fields)) return pass(text);
  const rest = { ...fields };
  delete rest[PIN_FIELD];
  pass(JSON.stringify(rest));
}

function touchReport(req: http.IncomingMessage, res: http.ServerResponse, id: string, lock: RemoteLock) {
  if (req.method !== "POST") return send(res, 405, "Method not allowed");
  if (!isJson(req)) return sendJson(res, 415, { ok: false, error: "bad-request" });
  lock.touched(id);
  req.resume();
  sendJson(res, 200, { ok: true });
}

// The panel's tailnet address: the last one in X-Forwarded-For, the one `tailscale serve` added (#200040230).
function tailnetAddressOf(req: http.IncomingMessage): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  return (Array.isArray(forwarded) ? forwarded.join(",") : (forwarded ?? "")).split(",").map((ip) => ip.trim()).filter(Boolean).at(-1) ?? null;
}

async function claim(req: http.IncomingMessage, res: http.ServerResponse, devices: DeviceKeys, seen: GatewayOptions["seen"], lock: RemoteLock) {
  if (req.method !== "POST") return send(res, 405, "Method not allowed");
  if (!isJson(req)) return sendJson(res, 415, { ok: false, error: "bad-request" });
  let code: unknown;
  try {
    code = (JSON.parse((await readBody(req)) ?? "") as { code?: unknown }).code;
  } catch {
    code = undefined;
  }
  const claimed = typeof code === "string" ? devices.claim(code) : null;
  if (claimed === null) return sendJson(res, 401, { ok: false, error: "not-paired" });
  // The code came over the cable a moment ago, at the Mac: the R1 starts open, as if just touched (#200040231).
  lock.unlock(claimed.id);
  seen?.(claimed.id, tailnetAddressOf(req));
  return sendJson(res, 200, { ok: true, key: claimed.key });
}

export function createGateway({ runnerPort, distDir, token, devices, tailnetName, seen, lock, isMerge }: GatewayOptions): http.Server {
  return http.createServer((req, res) => {
    notFramed(res);
    const name = tailnetName();
    if (!name || req.headers.host !== name) return send(res, 421, "This gateway only answers at the Mac's tailnet address");
    if (req.method === "POST" && req.headers.origin !== undefined && req.headers.origin !== `https://${name}`) return send(res, 403, "Forbidden");

    const { pathname, search } = new URL(req.url ?? "/", `https://${name}`);
    if (MAC_ONLY(pathname)) return send(res, 403, "The setup page answers on the Mac only");
    if (pathname === "/api/claim") return void claim(req, res, devices, seen, lock);
    if (pathname.startsWith("/api/")) {
      const id = devices.find(bearerOf(req));
      if (id === null) return sendJson(res, 401, { ok: false, error: "not-paired" });
      seen?.(id, tailnetAddressOf(req));
      if (pathname === TOUCH_PATH) return touchReport(req, res, id, lock);
      const path = pathname + search;
      const pass: Pass = (body) => passOn(req, res, path, runnerPort, token(), body);
      if (req.method === "POST" && GUARDED.has(pathname)) return void guardedPress({ req, res, pathname, path, id }, lock, isMerge, pass);
      if (req.method === "POST") lock.touched(id);
      return pass();
    }
    if (req.method !== "GET") return send(res, 405, "Method not allowed");
    return void serveApp(distDir, pathname, res);
  });
}
