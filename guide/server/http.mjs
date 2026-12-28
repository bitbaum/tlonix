// The guide's two doors, both private to this user:
//   - 127.0.0.1:<port> for the window: every /api call carries a token that
//     only the window was given (in its address's fragment), the Host must be
//     ours and a foreign Origin is refused, so a web page in some browser can
//     neither call it nor read it (no CORS, no DNS rebinding);
//   - a Unix socket in $XDG_RUNTIME_DIR (mode 0600) for the MCP server and
//     the command line.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { timingSafeEqual } from "node:crypto";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".wasm": "application/wasm", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json" };

const SECURITY = {
  "content-security-policy": "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

function same(a, b) {
  const x = Buffer.from(String(a || ""));
  const y = Buffer.from(String(b || ""));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", ...SECURITY });
  res.end(JSON.stringify(body));
}

export async function readBody(req, limit = 1 << 20) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > limit) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req, limit) {
  const b = await readBody(req, limit);
  if (!b.length) return {};
  try {
    return JSON.parse(b.toString("utf8"));
  } catch {
    throw Object.assign(new Error("not JSON"), { status: 400 });
  }
}

/** One part of a multipart/form-data body, by name. */
export function multipartPart(body, contentType, name) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || "");
  if (!m) return null;
  const boundary = Buffer.from(`--${m[1] || m[2]}`);
  let start = body.indexOf(boundary);
  while (start !== -1) {
    const next = body.indexOf(boundary, start + boundary.length);
    if (next === -1) break;
    const part = body.subarray(start + boundary.length + 2, next - 2);
    const headEnd = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, headEnd).toString("utf8");
    if (new RegExp(`name="${name}"`).test(head)) return { head, data: part.subarray(headEnd + 4) };
    start = next;
  }
  return null;
}

export function sse(res) {
  res.writeHead(200, { "content-type": "text/event-stream", connection: "keep-alive", ...SECURITY });
  res.write(": open\n\n");
  return (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * routes: { "GET /api/x": async (req, res, url) => body | undefined }
 * A handler returns a body to send as JSON, or writes the response itself.
 */
export function makeServer({ routes, token, uiDir, port, log, own = () => null }) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      const host = req.headers.host || "";
      const viaSocket = !req.socket.remotePort && !req.socket.remoteAddress;
      if (!viaSocket && host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return json(res, 421, { error: "wrong host" });
      if (req.headers.origin && req.headers.origin !== `http://${host}`) return json(res, 403, { error: "foreign origin" });
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/mcp/")) {
        if (!same(req.headers["x-guide-token"], token)) return json(res, 401, { error: "no token" });
        const h = routes[`${req.method} ${url.pathname}`];
        if (!h) return json(res, 404, { error: "no such call" });
        const out = await h(req, res, url);
        if (out !== undefined && !res.headersSent) json(res, 200, out);
        return;
      }
      if (req.method !== "GET") return json(res, 405, { error: "method" });
      const rel = url.pathname === "/" ? "index.html" : normalize(url.pathname).replace(/^(\.\.[/\\])+/, "").replace(/^\//, "");
      const file = join(uiDir, rel);
      if (!file.startsWith(uiDir)) return json(res, 403, { error: "no" });
      // `own`: a picture that was made here and is not one of the window's files.
      const data = await readFile(own(rel) ?? file).catch(() => null);
      if (!data) return json(res, 404, { error: "not found" });
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", ...SECURITY, "cache-control": rel.startsWith("fonts/") ? "max-age=86400" : "no-store" });
      res.end(data);
    } catch (e) {
      const status = e.status || (e.name === "InvalidValue" || e.constructor?.name === "InvalidValue" ? 422 : 500);
      log?.(`${req.method} ${url.pathname}: ${e.message}`);
      if (!res.headersSent) json(res, status, { error: e.message });
      else res.end();
    }
  });
}
