#!/usr/bin/env node
// Starts the built server the way the box does and checks what a browser gets.
//
//   pnpm run build && node scripts/smoke.mjs
//
// The website's own files are served by Next's file server from public/, with
// the rewrites and headers of next.config.ts. No unit test can see that: it
// only exists once the thing is built and running. So this is where the
// static site's promises are kept: the same addresses as before, the security
// headers, byte ranges for the music, caching, a real 404.
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { ROOT, startBuiltServer } from "./lib/built-server.mjs";

const server = await startBuiltServer().catch((error) => {
  console.error(`smoke: ${error.message}`);
  process.exit(1);
});
const { origin } = server;

const failures = [];
let checks = 0;
function expect(what, ok, detail = "") {
  checks++;
  if (!ok) failures.push(detail ? `${what}: ${detail}` : what);
}
const get = (path, init = {}) => fetch(origin + path, { redirect: "manual", ...init });
// A request exactly as written. fetch() adds "Cache-Control: no-cache" to any
// request that carries If-None-Match, which no browser revalidating its own
// copy does, and a server rightly answers that with the whole file.
const raw = (path, headers = {}, method = "GET") =>
  new Promise((resolve, reject) => {
    const req = httpRequest(origin + path, { method, headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on("error", reject);
    req.end();
  });

async function run() {
  // The staged page: stage.mjs stamps asset addresses, so it is no longer site/'s byte for byte.
  const indexFile = readFileSync(join(ROOT, "public", "index.html"));

  // ---- pages
  const home = await get("/");
  const homeBody = Buffer.from(await home.arrayBuffer());
  expect("/ is 200", home.status === 200, String(home.status));
  expect("/ is html", /^text\/html/.test(home.headers.get("content-type") ?? ""));
  expect("/ is the staged index.html, byte for byte", homeBody.equals(indexFile));
  expect(
    "/ names its stylesheet with a fingerprint, so a release never mixes",
    /href="style\.css\?v=[0-9a-f]{10}"/.test(homeBody.toString("utf8")),
  );
  expect("/ is revalidated every time", home.headers.get("cache-control") === "no-cache");
  const csp = home.headers.get("content-security-policy") ?? "";
  expect("/ may not be framed", csp.includes("frame-ancestors 'none'"), csp);
  expect("/ loads only its own origin", csp.includes("default-src 'self'"));
  expect(
    "/ sends HSTS",
    (home.headers.get("strict-transport-security") ?? "").includes("max-age="),
  );
  expect("/ sends nosniff", home.headers.get("x-content-type-options") === "nosniff");
  expect("/ sends X-Frame-Options", home.headers.get("x-frame-options") === "DENY");
  // The shared sign-in (heteronymous.orangecat.ch) shows the mark; nothing else may be used elsewhere.
  const mark = await get("/img/brand/mark-day.svg");
  expect(
    "the mark may be shown by the sign-in service, and only the mark",
    mark.headers.get("cross-origin-resource-policy") === "cross-origin" &&
      home.headers.get("cross-origin-resource-policy") === "same-origin",
  );
  expect("/ sends a referrer policy", Boolean(home.headers.get("referrer-policy")));
  expect("/ sends a permissions policy", Boolean(home.headers.get("permissions-policy")));
  expect("/ does not say what serves it", !home.headers.get("x-powered-by"));

  const withExt = await get("/technology.html");
  const withoutExt = await get("/technology");
  const a = Buffer.from(await withExt.arrayBuffer());
  const b = Buffer.from(await withoutExt.arrayBuffer());
  expect("/technology.html is 200", withExt.status === 200, String(withExt.status));
  expect("/technology is 200", withoutExt.status === 200, String(withoutExt.status));
  expect("a page is the same with and without .html", a.equals(b) && a.length > 0);
  expect(
    "a page is the staged file",
    a.equals(readFileSync(join(ROOT, "public", "technology.html"))),
  );
  expect("/technology.html is revalidated", withExt.headers.get("cache-control") === "no-cache");
  expect("/technology is revalidated", withoutExt.headers.get("cache-control") === "no-cache");
  expect("/index.html is 200", (await get("/index.html")).status === 200);

  // ---- code and data are revalidated on every visit, so a release shows at once
  for (const path of ["/js/common.js", "/log.xml"]) {
    const res = await get(path);
    if (res.status !== 200) continue; // a file the site may not have; pages are checked elsewhere
    expect(
      `${path} is revalidated on every visit`,
      res.headers.get("cache-control") === "no-cache",
      res.headers.get("cache-control") ?? "",
    );
  }

  // ---- the log's feed is served as Atom, so feed readers take it
  const feed = await get("/log.xml");
  expect("/log.xml is 200", feed.status === 200, String(feed.status));
  expect(
    "/log.xml is application/atom+xml",
    (feed.headers.get("content-type") ?? "").startsWith("application/atom+xml"),
    feed.headers.get("content-type") ?? "",
  );

  // ---- translated sites: /de is de/index.html, /de/technology is its page
  const locales = JSON.parse(readFileSync(join(ROOT, "site", "i18n", "locales.json"), "utf8"))
    .map((l) => l.code)
    .filter((c) => c !== "en");
  for (const code of locales) {
    const root = await get(`/${code}`);
    const rootBody = Buffer.from(await root.arrayBuffer());
    expect(`/${code} is 200`, root.status === 200, String(root.status));
    expect(
      `/${code} is the staged ${code}/index.html`,
      rootBody.equals(readFileSync(join(ROOT, "public", code, "index.html"))),
    );
    expect(`/${code}/technology is 200`, (await get(`/${code}/technology`)).status === 200);
  }

  // ---- assets
  const css = await get("/style.css");
  expect("/style.css is css", /^text\/css/.test(css.headers.get("content-type") ?? ""));
  expect(
    "a stylesheet is revalidated on every visit",
    css.headers.get("cache-control") === "no-cache",
    css.headers.get("cache-control") ?? "none",
  );
  const media = await get("/fonts/cormorant-italic.woff2");
  expect(
    "media is cached for an hour",
    (media.headers.get("cache-control") ?? "").includes("max-age=3600"),
    media.headers.get("cache-control") ?? "none",
  );
  expect("an asset carries the security headers", css.headers.has("content-security-policy"));
  const etag = css.headers.get("etag");
  expect("an asset has an ETag", Boolean(etag));
  const again = await raw("/style.css", { "if-none-match": etag ?? "" });
  expect("a matching ETag is 304", again.status === 304, String(again.status));
  expect("a 304 has no body", again.body.length === 0);
  const changed = await raw("/style.css", { "if-none-match": '"something-else"' });
  expect("another ETag gets the file", changed.status === 200 && changed.body.length > 0);
  const js = await get("/js/common.js");
  expect("a script is javascript", /javascript/.test(js.headers.get("content-type") ?? ""));
  const font = await get("/fonts/inter-var.woff2");
  expect("a font is woff2", font.headers.get("content-type") === "font/woff2");
  const head = await get("/style.css", { method: "HEAD" });
  expect("HEAD is 200 with no body", head.status === 200 && (await head.text()) === "");

  // ---- byte ranges (the music seeks with them)
  const size = readFileSync(join(ROOT, "site", "style.css")).length;
  const range = await get("/style.css", { headers: { range: "bytes=0-99" } });
  expect("a range is 206", range.status === 206, String(range.status));
  expect(
    "a range says which bytes",
    range.headers.get("content-range") === `bytes 0-99/${size}`,
    range.headers.get("content-range") ?? "none",
  );
  expect("a range is as long as asked", (await range.arrayBuffer()).byteLength === 100);
  const tail = await get("/style.css", { headers: { range: "bytes=-50" } });
  expect("the last bytes can be asked for", tail.status === 206, String(tail.status));
  expect("and are that many", (await tail.arrayBuffer()).byteLength === 50);
  const music = await get("/audio/bach-wtc-prelude-1.mp3", {
    headers: { range: "bytes=1000-1999" },
  });
  expect("music seeks by range", music.status === 206, String(music.status));
  expect("music is audio", music.headers.get("content-type") === "audio/mpeg");
  expect("music says it takes ranges", music.headers.get("accept-ranges") === "bytes");
  await music.arrayBuffer();
  const beyond = await get("/style.css", { headers: { range: `bytes=${size + 10}-` } });
  expect("a range past the end is 416", beyond.status === 416, String(beyond.status));
  expect(
    "a 416 says how long the file is",
    beyond.headers.get("content-range") === `bytes */${size}`,
    beyond.headers.get("content-range") ?? "none",
  );

  // ---- what must not be served
  const missing = await get("/no-such-page");
  expect("an unknown address is 404", missing.status === 404, String(missing.status));
  expect("the 404 is a page of the site", (await missing.text()).includes("Tlonix"));
  for (const path of ["/.env", "/.git/config", "/..%2fpackage.json", "/%2e%2e/package.json"]) {
    const res = await get(path);
    expect(`${path} is not served`, res.status === 404 || res.status === 400, String(res.status));
  }
  for (const path of ["/style.css", "/", "/technology", "/ask/embed"]) {
    const post = await get(path, { method: "POST", body: "x=1" });
    expect(`${path} answers GET and HEAD only`, post.status === 405, String(post.status));
    expect(`${path} says which methods it takes`, post.headers.get("allow") === "GET, HEAD");
  }
  const refused = await get("/", { method: "DELETE" });
  expect(
    "a refusal carries the security headers too",
    refused.headers.has("content-security-policy"),
  );

  // ---- the server's own routes
  const health = await get("/api/health");
  const state = await health.json();
  expect("health is ok", health.status === 200 && state.ok === true && state.app === "tlonix");
  expect("health is never cached", health.headers.get("cache-control") === "no-store");
  expect("health says sign-up is off without a database", state.db === "unconfigured");
  expect("health says the guide rests without a key", state.ask === false);

  const weather = await get("/api/weather?lat=abc&lon=1");
  expect("weather refuses a bad coordinate", weather.status === 400, String(weather.status));

  const embed = await get("/ask/embed?theme=day");
  const embedCsp = embed.headers.get("content-security-policy") ?? "";
  expect("/ask/embed is 200", embed.status === 200, String(embed.status));
  expect(
    "/ask/embed may be framed by the site only",
    embedCsp.includes("frame-ancestors 'self'") && !embedCsp.includes("frame-ancestors 'none'"),
    embedCsp,
  );
  expect(
    "/ask/embed allows same-origin framing",
    embed.headers.get("x-frame-options") === "SAMEORIGIN",
  );
  expect("/ask/embed is the chat", (await embed.text()).includes("ck-screen"));
  const loader = await get("/ask/loader.js");
  expect("/ask/loader.js is served", loader.status === 200, String(loader.status));
  expect("the loader is javascript", /javascript/.test(loader.headers.get("content-type") ?? ""));
  expect("the loader defines the panel", (await loader.text()).includes("tlonixAskPanel"));

  // Without a database and without a key nothing breaks: sign-up says it is
  // off, and the guide hands over the pages instead of an answer.
  const signup = await get("/api/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "reader@example.org" }),
  });
  expect("sign-up without a database is 503", signup.status === 503, String(signup.status));
  const bad = await get("/api/signup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "not an address" }),
  });
  expect("sign-up refuses a bad address", bad.status === 400, String(bad.status));

  const ask = await get("/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ question: "What happens when an update breaks something?" }),
  });
  const answer = await ask.json();
  expect("ask answers without a key", ask.status === 200, String(ask.status));
  expect("the guide rests and links the pages", answer.mode === "resting", answer.mode);
  expect("the resting answer links into the site", /\]\(\/[a-z]/.test(answer.answer ?? ""));

  const confirm = await get("/signup/confirm");
  expect("/signup/confirm is a page", confirm.status === 200, String(confirm.status));
  const unsubscribe = await get("/signup/unsubscribe?done=yes");
  expect("/signup/unsubscribe is a page", unsubscribe.status === 200, String(unsubscribe.status));
  expect("it says the address is removed", (await unsubscribe.text()).includes("removed"));

  // ---- the portal, switched off (no TLONIX_PORTAL here): as if it did not
  // exist, while its loader is served empty, so no page asks the server anything.
  expect("health says the portal is off", state.portal === "off", String(state.portal));
  for (const path of [
    "/me",
    "/link",
    "/me/account",
    "/me/security",
    "/me/computers",
    "/me/saved",
    "/sign-in",
    "/account/menu",
    "/manage",
    "/manage/people",
    "/manage/join",
    "/api/account/summary",
    "/api/account/computers",
    "/api/computers/setup",
    "/api/library/saved",
  ]) {
    const res = await get(path);
    expect(`${path} is 404 while the portal is off`, res.status === 404, String(res.status));
  }
  const authOff = await get("/api/auth/sign-in/magic-link", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "reader@example.org" }),
  });
  expect(
    "accounts are 404 while the portal is off",
    authOff.status === 404,
    String(authOff.status),
  );
  const accountLoader = await get("/account/loader.js");
  expect(
    "/account/loader.js is served",
    accountLoader.status === 200,
    String(accountLoader.status),
  );
  expect(
    "the account loader is javascript",
    /javascript/.test(accountLoader.headers.get("content-type") ?? ""),
  );
  const loaderText = await accountLoader.text();
  expect(
    "the account loader is empty while the portal is off (a page asks nothing)",
    !loaderText.includes("fetch(") && loaderText.includes("not open"),
    loaderText.slice(0, 80),
  );
}

let error = null;
try {
  await run();
} catch (caught) {
  error = caught;
} finally {
  server.stop();
}

if (error || failures.length) {
  if (error) console.error(`smoke: ${error.message}`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  console.error(`--- server output ---\n${server.log().slice(-4000)}`);
  process.exit(1);
}
console.log(`smoke: ${checks} checks passed against the built server`);
