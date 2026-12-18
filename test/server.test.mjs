import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createSiteServer } from "../server.mjs";

// The site is replaced wholesale when it is refreshed, so the tests take their
// sample files from whatever site/ holds instead of naming them.
const SITE = fileURLToPath(new URL("../site/", import.meta.url));
const SITE_FILES = readdirSync(SITE, { recursive: true }).map((f) => "/" + f.split("\\").join("/"));
const sample = (ext) => SITE_FILES.find((f) => f.endsWith(ext));
const PAGE = SITE_FILES.find((f) => f.endsWith(".html") && !f.endsWith("/index.html") && !f.endsWith("/404.html"));
const CSS = sample(".css");

let server;
let base;

before(async () => {
  server = createSiteServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((r) => server.close(r)));

test("GET /api/health is 200 JSON and never cached", async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^application\/json/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.app, "tlonix");
  assert.ok("commit" in body);
});

test("/ serves index.html with security headers, revalidated", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(res.headers.get("cache-control"), "no-cache");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(res.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.match(await res.text(), /<html/i);
});

test("a page answers with and without .html", async () => {
  const a = await fetch(`${base}${PAGE}`);
  const b = await fetch(`${base}${PAGE.slice(0, -".html".length)}`);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(await a.text(), await b.text());
});

test("assets get their MIME type and an hour's cache", async () => {
  for (const [ext, type] of [
    [".css", "text/css; charset=utf-8"],
    [".js", "text/javascript; charset=utf-8"],
    [".svg", "image/svg+xml"],
    [".woff2", "font/woff2"],
    [".webp", "image/webp"],
    [".mp3", "audio/mpeg"],
  ]) {
    const path = sample(ext);
    if (!path) continue; // the site has no such file today
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("content-type"), type, path);
    assert.match(res.headers.get("cache-control"), /max-age=3600/, path);
    await res.arrayBuffer();
  }
});

test("an ETag match answers 304", async () => {
  const first = await fetch(`${base}${CSS}`);
  await first.arrayBuffer();
  const etag = first.headers.get("etag");
  assert.ok(etag);
  const again = await fetch(`${base}${CSS}`, { headers: { "if-none-match": etag } });
  assert.equal(again.status, 304);
});

test("byte ranges answer 206 (Safari needs them for audio)", async () => {
  const full = Buffer.from(await (await fetch(`${base}${CSS}`)).arrayBuffer());
  const res = await fetch(`${base}${CSS}`, { headers: { range: "bytes=0-9" } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("content-range"), `bytes 0-9/${full.length}`);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), full.subarray(0, 10));
  const bad = await fetch(`${base}${CSS}`, { headers: { range: `bytes=${full.length}-` } });
  assert.equal(bad.status, 416);
});

test("unknown paths get the 404 page", async () => {
  const res = await fetch(`${base}/no-such-page`);
  assert.equal(res.status, 404);
  assert.match(res.headers.get("content-type"), /^text\/html/);
  assert.match(await res.text(), /Tlonix/);
});

test("nothing outside site/ and no dotfiles are served", async () => {
  for (const path of ["/../server.mjs", "/%2e%2e/server.mjs", "/..%2fpackage.json", "/.gitignore", "/js/%00x"]) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 404, path);
    await res.arrayBuffer();
  }
});

test("a directory without its slash is redirected", async () => {
  const res = await fetch(`${base}/img`, { redirect: "manual" });
  assert.equal(res.status, 308);
  assert.equal(res.headers.get("location"), "/img/");
});

test("only GET and HEAD", async () => {
  const res = await fetch(`${base}/`, { method: "POST", body: "x" });
  assert.equal(res.status, 405);
  const head = await fetch(`${base}/`, { method: "HEAD" });
  assert.equal(head.status, 200);
});
