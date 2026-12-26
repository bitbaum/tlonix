#!/usr/bin/env node
// Fails if any page, stylesheet or script points at a local file that does not exist, at an
// anchor that no page defines, or at a root-absolute path (the site must work from any path).
// No dependencies: node scripts/check-assets.mjs
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { logPage, readEntries } from "./lib/log.mjs";

// The website lives in site/.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "site");
const SKIP = new Set([".git", "node_modules", "repo-docs", "scripts"]);
// Addresses the server answers itself rather than from a file in site/ (client/ask-loader.js,
// app/ask/embed, client/account-loader.js), and the one scripts/stage.mjs makes from a package:
// a page at the site root may point at them.
const SERVED = new Set(["ask/loader.js", "ask/embed", "account/loader.js", "js/vendor/soundkit.js"]);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if ([".html", ".css", ".js"].includes(extname(p))) files.push(p);
  }
})(ROOT);

// The log's pages as they are served: with their entries (site/log/).
const entries = readEntries(ROOT);
const page = (f) => logPage(relative(ROOT, f).split("\\").join("/"), readFileSync(f, "utf8"), entries);

const problems = [];
const rel = (p) => relative(ROOT, p);
const external = (u) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
const ids = new Map(); // page -> Set of ids, including ids that scripts write into every page
const scriptIds = new Set();
for (const f of files.filter((f) => f.endsWith(".js"))) for (const m of readFileSync(f, "utf8").matchAll(/\bid="([^"$]+)"/g)) scriptIds.add(m[1]);
for (const f of files.filter((f) => f.endsWith(".html"))) ids.set(rel(f), new Set([...page(f).matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])));

function check(from, url, base) {
  if (!url || external(url) || url.startsWith("data:") || url.startsWith("%23") || url.includes("${") || url.includes("<")) return;
  if (url.startsWith("/")) { problems.push(`${rel(from)}: root-absolute path ${url}`); return; }
  const [pathPart, hash] = url.split("#");
  const path = pathPart.split("?")[0];
  if (base === ROOT && SERVED.has(path)) return;
  const target = path ? join(base, decodeURIComponent(path)) : from;
  if (path && !existsSync(target)) { problems.push(`${rel(from)}: missing ${url}`); return; }
  if (hash && target.endsWith(".html")) {
    const known = ids.get(rel(target));
    if (known && !known.has(hash) && !scriptIds.has(hash)) problems.push(`${rel(from)}: no #${hash} in ${rel(target)}`);
  }
}

for (const f of files) {
  const text = page(f);
  const ext = extname(f);
  if (ext === ".html") {
    const noComments = text.replace(/<!--[\s\S]*?-->/g, "");
    // A <base href> (the translated pages under de/, fr/... use "../") moves
    // where every relative reference in the page resolves from.
    const baseHref = noComments.match(/<base\s[^>]*href="([^"]*)"/)?.[1];
    // resolve, not join: join keeps the trailing slash of "../", so a translated page's base
    // never equalled ROOT and the addresses the server answers looked missing.
    const base = baseHref ? resolve(dirname(f), baseHref) : dirname(f);
    const refs = noComments.replace(/<base\s[^>]*>/g, "");
    for (const m of refs.matchAll(/\s(?:src|href|poster|data-src)="([^"]*)"/g)) check(f, m[1], base);
    for (const m of refs.matchAll(/\ssrcset="([^"]*)"/g)) m[1].split(",").forEach((c) => check(f, c.trim().split(/\s+/)[0], base));
    for (const m of refs.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) check(f, m[1], base);
  } else if (ext === ".css") {
    for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) check(f, m[1], dirname(f));
  } else {
    // scripts run in a page at the site root, so their paths resolve from there
    for (const m of text.matchAll(/["'`]((?:img|audio|fonts|js|css)\/[^"'`\s]+)["'`]/g)) check(f, m[1], ROOT);
    for (const m of text.matchAll(/href="([^"]+)"/g)) check(f, m[1], ROOT);
    for (const m of text.matchAll(/\bfile: "([^"]+)"/g)) check(f, `audio/${m[1]}.mp3`, ROOT);
  }
}

// What the pages say Virgil knows is counted, not remembered: "32 settings" stayed on the site
// until he knew 55. Every number before these words must be the catalogue's own; so must the number of
// recordings, which said 111 in one place and 139 in another when there were 186.
const counted = (file, key) => {
  const list = JSON.parse(readFileSync(join(ROOT, "..", "guide", file), "utf8"));
  return (Array.isArray(list) ? list : list[key]).length;
};
const COUNTS = [
  [/\b(\d+) (?:settings|Einstellungen|ajustes|réglages|configurações)\b/g, counted("catalogue.json", "settings")],
  [/\b(\d+) (?:moods|Stimmungen|ambientes|ambiances|climas)\b/g, counted("moods.json", "moods")],
  [/\b(\d+) (?:recordings|Aufnahmen|grabaciones|enregistrements|gravações)\b/g, counted("../site/data/music.json", "tracks")],
];
for (const f of files.filter((f) => f.endsWith(".html") && !f.endsWith("log.html"))) {
  const text = readFileSync(f, "utf8");
  for (const [words, n] of COUNTS)
    for (const m of text.matchAll(words))
      if (Number(m[1]) !== n) problems.push(`${rel(f)}: says "${m[0]}", there are ${n}`);
}

if (problems.length) {
  console.error(`check-assets: ${problems.length} problem(s)\n  ` + problems.join("\n  "));
  process.exit(1);
}
console.log(`check-assets: ${files.length} files, every local reference resolves`);
