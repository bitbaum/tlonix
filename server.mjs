// The Tlonix website: static files from ./site, served by Node with no
// dependencies. It runs behind Caddy on the bitbaum box, which terminates TLS
// and compresses responses (loki scripts/hetzner/lib.sh caddy_vhost); this
// process only answers on 127.0.0.1:$PORT.
//
// GET /api/health answers 200 with the commit it was built from, which is how
// a deploy is checked from outside. GET /api/weather is the sky's weather,
// fetched server-side (see below).
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = resolve(HERE, "site");
// deploy.sh stamps a release receipt at public/.well-known/fleet-release.json.
const PUBLIC = resolve(HERE, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
};

// The site has no third-party requests and one inline script per page (the
// no-js -> js class swap), hence 'unsafe-inline' for scripts and nothing else.
const SECURITY_HEADERS = {
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=(), browsing-topics=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

// HTML is revalidated on every visit so a deploy shows at once. Asset names
// are not content-hashed, so they are cached for an hour, then revalidated
// by ETag (a 304 costs a round trip, not the file).
const cacheControl = (ext) =>
  ext === ".html" ? "no-cache" : "public, max-age=3600, stale-while-revalidate=86400";

async function readRelease() {
  try {
    return JSON.parse(await readFile(join(HERE, "release.json"), "utf8"));
  } catch {
    return { commit: process.env.COMMIT_SHA || null, builtAt: null };
  }
}

async function fileAt(path) {
  try {
    const s = await stat(path);
    return s.isFile() ? s : null;
  } catch {
    return null;
  }
}

// The file a URL path names, or a redirect. null means 404.
async function locate(urlPath) {
  if (urlPath === "/.well-known/fleet-release.json") {
    const p = join(PUBLIC, ".well-known", "fleet-release.json");
    const s = await fileAt(p);
    return s ? { path: p, stat: s } : null;
  }
  // No dotfiles and no escaping the site directory.
  if (urlPath.split("/").some((seg) => seg.startsWith("."))) return null;
  const target = resolve(SITE, "." + urlPath);
  const rel = relative(SITE, target);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null;

  let s = null;
  try {
    s = await stat(target);
  } catch {}
  if (s?.isDirectory()) {
    if (!urlPath.endsWith("/")) return { redirect: urlPath + "/" };
    const p = join(target, "index.html");
    const i = await fileAt(p);
    return i ? { path: p, stat: i } : null;
  }
  if (s?.isFile()) return { path: target, stat: s };
  // The pages link to each other as mission.html; /mission serves it too.
  if (!extname(urlPath) && !urlPath.endsWith("/")) {
    const p = target + ".html";
    const h = await fileAt(p);
    if (h) return { path: p, stat: h };
  }
  return null;
}

const NOT_FOUND_FALLBACK = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Not found · Tlonix</title>
<style>html{background:#05060a;color:#d9dce6;font:16px/1.6 system-ui,sans-serif}main{max-width:32rem;margin:20vh auto;padding:0 1.5rem}a{color:inherit}</style>
</head><body><main><h1>Nothing here.</h1><p>This page does not exist. <a href="/">Back to Tlonix</a>.</p></main></body></html>
`;

async function notFound(req, res) {
  const custom = join(SITE, "404.html");
  const body = (await fileAt(custom)) ? await readFile(custom) : Buffer.from(NOT_FOUND_FALLBACK);
  res.writeHead(404, {
    ...SECURITY_HEADERS,
    "Content-Type": MIME[".html"],
    "Content-Length": body.length,
    "Cache-Control": "no-cache",
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

function sendFile(req, res, { path, stat: s }) {
  const ext = extname(path).toLowerCase();
  const etag = `W/"${s.size.toString(16)}-${Math.floor(s.mtimeMs).toString(16)}"`;
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": cacheControl(ext),
    ETag: etag,
    "Last-Modified": s.mtime.toUTCString(),
    "Accept-Ranges": "bytes",
  };
  const inm = req.headers["if-none-match"];
  if (inm && inm.split(/\s*,\s*/).includes(etag)) {
    res.writeHead(304, headers);
    return res.end();
  }

  // Byte ranges: Safari will not play audio from a server that ignores them.
  let start = 0;
  let end = s.size - 1;
  let status = 200;
  const range = req.headers.range;
  if (range && s.size > 0) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (m[1] === "" && m[2] === "")) {
      res.writeHead(416, { ...headers, "Content-Range": `bytes */${s.size}` });
      return res.end();
    }
    if (m[1] === "") {
      start = Math.max(0, s.size - Number(m[2]));
    } else {
      start = Number(m[1]);
      if (m[2] !== "") end = Math.min(end, Number(m[2]));
    }
    if (start > end || start >= s.size) {
      res.writeHead(416, { ...headers, "Content-Range": `bytes */${s.size}` });
      return res.end();
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${s.size}`;
  }
  headers["Content-Length"] = s.size === 0 ? 0 : end - start + 1;
  res.writeHead(status, headers);
  if (req.method === "HEAD" || s.size === 0) return res.end();
  const stream = createReadStream(path, { start, end });
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

// ---------------------------------------------------------------- weather
// GET /api/weather?lat=47.4&lon=8.5 -> {cloud, rain, snow, fog, code, isDay},
// the current sky over a 0.1-degree cell (about 11 km) from Open-Meteo,
// fetched here so the visitor's browser talks to no one else. Coordinates are
// rounded on the server whatever the page sends, and the rounded cell is the
// only thing that goes upstream: no IP, no headers of the visitor's, nothing
// logged about who asked or where.
const WEATHER_TTL_MS = 10 * 60 * 1000;
const WEATHER_MAX_CELLS = 500;
const WEATHER_TIMEOUT_MS = 5000;
// Every cache miss is one call to Open-Meteo's free, rate-limited API. A
// script walking the grid would otherwise spend it for every visitor; past
// this many misses a minute, new cells answer 503 until the minute turns.
const WEATHER_UPSTREAM_PER_MINUTE = 60;
const WEATHER_FIELDS = "cloud_cover,precipitation,rain,snowfall,weather_code,visibility,is_day";

// One decimal, inside the range, or null. "-0" becomes 0 so it shares a cell.
export function parseCoordinate(raw, limit) {
  if (typeof raw !== "string" || !/^-?\d{1,3}(\.\d{1,12})?$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || Math.abs(n) > limit) return null;
  return Math.round(n * 10) / 10 || 0;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function compactWeather(current) {
  const code = num(current?.weather_code);
  const visibility = num(current?.visibility);
  return {
    cloud: num(current?.cloud_cover),
    rain: num(current?.rain) ?? num(current?.precipitation),
    snow: num(current?.snowfall),
    // WMO 45 and 48 are fog; under a kilometre of visibility reads as fog too.
    fog: code === 45 || code === 48 || (visibility !== null && visibility < 1000),
    code,
    isDay: current?.is_day === 1,
  };
}

export function createWeather({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  upstreamPerMinute = WEATHER_UPSTREAM_PER_MINUTE,
} = {}) {
  const cache = new Map(); // "lat,lon" -> { at, value }, oldest first
  const inflight = new Map(); // "lat,lon" -> Promise, so a burst makes one call
  let minute = 0;
  let missesThisMinute = 0;

  async function fetchCell(lat, lon) {
    const url =
      "https://api.open-meteo.com/v1/forecast" +
      `?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=${WEATHER_FIELDS}`;
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
      headers: { accept: "application/json", "user-agent": "tlonix-site" },
    });
    if (!res.ok) throw new Error(`upstream answered ${res.status}`);
    const body = await res.json();
    if (!body || typeof body.current !== "object") throw new Error("upstream sent no current weather");
    return compactWeather(body.current);
  }

  return async function weatherAt(lat, lon) {
    const key = `${lat},${lon}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < WEATHER_TTL_MS) return hit.value;
    if (inflight.has(key)) return inflight.get(key);

    const m = Math.floor(now() / 60000);
    if (m !== minute) {
      minute = m;
      missesThisMinute = 0;
    }
    if (++missesThisMinute > upstreamPerMinute) throw new Error("upstream budget spent for this minute");

    const pending = fetchCell(lat, lon)
      .then((value) => {
        cache.delete(key);
        cache.set(key, { at: now(), value });
        while (cache.size > WEATHER_MAX_CELLS) cache.delete(cache.keys().next().value);
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
    return pending;
  };
}

function sendJson(req, res, status, data, cacheControl) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": MIME[".json"],
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": cacheControl,
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

async function handleWeather(req, res, url, weatherAt) {
  const lat = parseCoordinate(url.searchParams.get("lat"), 90);
  const lon = parseCoordinate(url.searchParams.get("lon"), 180);
  if (lat === null || lon === null) {
    return sendJson(req, res, 400, { error: "lat (-90..90) and lon (-180..180) are required numbers" }, "no-store");
  }
  try {
    return sendJson(req, res, 200, await weatherAt(lat, lon), "public, max-age=600");
  } catch (err) {
    // The reason only: never the cell, never the visitor.
    console.error("weather unavailable:", err?.name === "TimeoutError" ? "upstream timed out" : err?.message);
    return sendJson(req, res, 503, { error: "weather unavailable" }, "no-store");
  }
}

export function createSiteServer({ weatherAt = createWeather() } = {}) {
  const releasePromise = readRelease();
  return createServer(async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { ...SECURITY_HEADERS, Allow: "GET, HEAD", "Content-Length": 0 });
        return res.end();
      }
      let url;
      let urlPath;
      try {
        url = new URL(req.url, "http://localhost");
        urlPath = decodeURIComponent(url.pathname);
      } catch {
        res.writeHead(400, { ...SECURITY_HEADERS, "Content-Length": 0 });
        return res.end();
      }
      if (urlPath.includes("\0") || urlPath.includes("\\")) return notFound(req, res);

      if (urlPath === "/api/health") {
        const release = await releasePromise;
        return sendJson(req, res, 200, { ok: true, app: "tlonix", commit: release.commit, builtAt: release.builtAt }, "no-store");
      }
      if (urlPath === "/api/weather") return handleWeather(req, res, url, weatherAt);

      const found = await locate(urlPath);
      if (!found) return notFound(req, res);
      if (found.redirect) {
        res.writeHead(308, { ...SECURITY_HEADERS, Location: found.redirect + url.search, "Content-Length": 0 });
        return res.end();
      }
      return sendFile(req, res, found);
    } catch (err) {
      // The path only: a query string can carry what a visitor typed.
      console.error("request failed:", req.url?.split("?")[0], err);
      if (!res.headersSent) res.writeHead(500, { ...SECURITY_HEADERS, "Content-Length": 0 });
      res.end();
    }
  });
}

export function start() {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOSTNAME || "127.0.0.1";
  const server = createSiteServer();
  server.listen(port, host, () => console.log(`tlonix site on http://${host}:${port}`));
  // systemd stops the unit with SIGTERM and waits only a few seconds.
  for (const sig of ["SIGTERM", "SIGINT"]) {
    process.on(sig, () => {
      server.close(() => process.exit(0));
      server.closeAllConnections?.();
      setTimeout(() => process.exit(0), 1500).unref();
    });
  }
  return server;
}

// `node server.mjs` (npm start). On the box the build's server.js calls start().
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) start();
