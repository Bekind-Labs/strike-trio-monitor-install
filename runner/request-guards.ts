// Who may talk to the runner once a request has arrived (#200039282, #200039699). It listens on 127.0.0.1 only
// (main.ts); these guards decide the rest:
//   - Host must be exactly localhost:<port> — the phone reaches it that way over `adb reverse`, and so
//     does the Mac's own browser. Anything else (the Mac's LAN address, a rebinding name) is refused.
//   - /api/* needs the pairing token in the Authorization header. The token is never served over HTTP;
//     the phone gets it over the cable (pairing.ts).
//   - A POST that names another Origin is refused, so a web page open on the Mac can't press buttons.
//   - A button press must be sent as JSON: a form on another page can post a form body or text without
//     asking first, JSON it cannot (#200039267).
//   - No other page may frame /setup or the panel to trick a tap, and no browser guesses a file's type from its bytes.
// It also holds the plain answer writers the server and its handlers share.
import { timingSafeEqual } from "node:crypto";
import type http from "node:http";

const MAX_BODY = 16 * 1024;

const NOT_FRAMED = { "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'none'", "x-content-type-options": "nosniff" };

export function send(res: http.ServerResponse, status: number, body: string, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
  res.end(body);
}

export const sendJson = (res: http.ServerResponse, status: number, value: unknown) =>
  send(res, status, JSON.stringify(value), "application/json");

export function notFramed(res: http.ServerResponse) {
  for (const [name, value] of Object.entries(NOT_FRAMED)) res.setHeader(name, value);
}

// Sets the no-framing headers on every answer, then refuses a request at another Host or a POST from another Origin.
// True when it has answered the request.
export function refuseStranger(req: http.IncomingMessage, res: http.ServerResponse, self: string): boolean {
  notFramed(res);
  if (req.headers.host !== self) {
    send(res, 421, "This runner only answers at http://" + self);
    return true;
  }
  if (req.method === "POST" && req.headers.origin !== undefined && !fromSelf(req, self)) {
    send(res, 403, "Forbidden");
    return true;
  }
  return false;
}

// The setup page's own forms are the only ones that may change the runner: a browser always names their Origin.
// No Origin is an app on the phone behind `adb reverse` or a script on the Mac.
export const fromSelf = (req: http.IncomingMessage, self: string) => req.headers.origin === `http://${self}`;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// What follows "Bearer " in the request's Authorization, or "" when there is none.
export const bearerOf = (req: http.IncomingMessage) => /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1] ?? "";

export function hasToken(req: http.IncomingMessage, token: string): boolean {
  const given = bearerOf(req);
  return Boolean(token) && given !== "" && sameSecret(given, token);
}

export const isJson = (req: http.IncomingMessage) => (req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase() === "application/json";

export function readBody(req: http.IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        resolve(null);
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", () => resolve(null));
  });
}

export function parseJson(text: string | null): unknown {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}
