// The built panel app, served from dist/ by the runner (server.ts) and by the gateway for remote panels (gateway.ts,
// #200040228). A path outside dist/ or without an extension gets index.html.
import type http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { send } from "./request-guards.ts";

export const CONTENT_TYPES: Record<string, string> = {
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

export async function serveApp(distDir: string, pathname: string, res: http.ServerResponse) {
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
