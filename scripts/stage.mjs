// Stage what Next serves as files. public/ is generated, never edited:
//
//   public/                          site/, copied as it is (the website)
//   public/ask/loader.js             client/ask-loader.js (opens the Ask panel)
//   public/js/vendor/soundkit.js     what the site's small player uses of
//                                    @bitbaum/soundkit (lib/sound.mjs)
//   public/account/loader.js         client/account-loader.js (the portal's header
//                                    control and the Library's save stars)
//   lib/site-files.generated.json    the size of every file above, by address
//   lib/library-works.generated.json the Library's works, id -> title (the portal)
//
// The website stays in site/ so refreshing it is still "replace site/". Next
// serves public/ with its own file server; deploy.sh (loki scripts/hetzner)
// copies public/ next to the standalone server.js.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LOG_PAGES, logFeed, logPage, readEntries } from "./lib/log.mjs";
import { bundleSound } from "./lib/sound.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
const PUBLIC = join(ROOT, "public");

if (!existsSync(join(SITE, "index.html"))) {
  console.error("stage: site/index.html is missing");
  process.exit(1);
}
// The app owns these paths; a site file there would be shadowed or would shadow.
// The portal adds account/ (its loader and the header frame), /me and /sign-in; /manage is the back office.
for (const taken of [
  "ask",
  "api",
  "signup",
  "_next",
  "account",
  "me",
  "me.html",
  "manage",
  "manage.html",
  "sign-in",
  "sign-in.html",
]) {
  if (existsSync(join(SITE, taken))) {
    console.error(`stage: site/${taken} collides with a path the server owns`);
    process.exit(1);
  }
}

rmSync(PUBLIC, { recursive: true, force: true });
cpSync(SITE, PUBLIC, {
  recursive: true,
  // No dotfiles: nothing hidden in site/ is meant to be served. And not the
  // log's entries: the pages below are made of them.
  filter: (src) => !src.split(/[\\/]/).pop().startsWith(".") && src !== join(SITE, "log"),
});
const entries = readEntries(SITE);
for (const page of LOG_PAGES)
  writeFileSync(join(PUBLIC, page), logPage(page, readFileSync(join(SITE, page), "utf8"), entries));
writeFileSync(
  join(PUBLIC, "log.xml"),
  logFeed(readFileSync(join(SITE, "log.xml"), "utf8"), entries),
);
mkdirSync(join(PUBLIC, "ask"), { recursive: true });
cpSync(join(ROOT, "client", "ask-loader.js"), join(PUBLIC, "ask", "loader.js"));
await bundleSound(join(PUBLIC, "js", "vendor", "soundkit.js"));
// The account loader is not a file in public/: app/account/loader.js/route.ts serves
// it only while the portal is open and an empty script otherwise, so a page with
// the portal off makes no request at all (and logs no 404).
writeFileSync(
  join(ROOT, "lib", "account-loader.generated.json"),
  JSON.stringify({ source: readFileSync(join(ROOT, "client", "account-loader.js"), "utf8") }) +
    "\n",
);

// The Library's works, for the portal: which ids may be saved, and the title
// "My library" shows for each. An entry is an <article class="lib-entry">; its
// id is data-work-id when the page emits one, else the article's own id.
const works = {};
const libraryPage = join(SITE, "library.html");
if (existsSync(libraryPage)) {
  const html = readFileSync(libraryPage, "utf8");
  // Plain text of a title: tags removed until none is left, entities decoded in ONE
  // pass (so "&amp;lt;" stays "&lt;"), and any stray angle bracket dropped.
  const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'" };
  const text = (s) => {
    let t = s;
    let prev;
    do {
      prev = t;
      t = t.replace(/<[^<>]*>/g, "");
    } while (t !== prev);
    return t
      .replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, e) => ENTITY[e])
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  };
  for (const [, attrs, body] of html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g)) {
    if (!/\bclass="[^"]*\blib-entry\b/.test(attrs)) continue;
    const id = (attrs.match(/\bdata-work-id="([^"]+)"/) ?? attrs.match(/\bid="([^"]+)"/))?.[1];
    const title = body.match(/<cite>([\s\S]*?)<\/cite>/)?.[1];
    if (id && /^[a-z0-9][a-z0-9-]{0,31}$/.test(id))
      works[id] = title ? text(title).slice(0, 200) : id;
  }
}
writeFileSync(join(ROOT, "lib", "library-works.generated.json"), JSON.stringify(works) + "\n");

// Every page names its own stylesheets and scripts with a fingerprint of their
// contents (style.css?v=3f2a91c0d4). A page from one release can then never be
// drawn with the styles or code of another, which a browser holding a page
// open across a deploy otherwise does. Only files that exist in public/ are
// stamped; an address the server answers itself (account/loader.js) is left as
// written. Translated pages resolve addresses against their <base href>.
const fingerprints = new Map();
const fingerprint = (file) => {
  if (!fingerprints.has(file))
    fingerprints.set(
      file,
      createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 10),
    );
  return fingerprints.get(file);
};
const pages = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? pages(join(dir, e.name))
      : e.name.endsWith(".html")
        ? [join(dir, e.name)]
        : [],
  );
let stamped = 0;
for (const page of pages(PUBLIC)) {
  const html = readFileSync(page, "utf8");
  const base = /<base\s+href="([^"]*)"/i.exec(html)?.[1] ?? "";
  const from = resolve(dirname(page), base);
  const out = html.replace(
    /(<(?:link|script)\b[^>]*?\s(?:href|src)=")([^"?#:]+\.(?:css|js|mjs))(")/gi,
    (whole, before, url, after) => {
      const file = url.startsWith("/") ? join(PUBLIC, url) : resolve(from, url);
      if (!file.startsWith(PUBLIC) || !existsSync(file)) return whole;
      stamped += 1;
      return `${before}${url}?v=${fingerprint(file)}${after}`;
    },
  );
  if (out !== html) writeFileSync(page, out);
}

// How long each served file is, by the address it is served at. proxy.ts reads
// it to refuse a byte range that starts past a file's end.
const sizes = {};
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path);
    else sizes[`/${relative(PUBLIC, path).split("\\").join("/")}`] = stat.size;
  }
})(PUBLIC);
writeFileSync(join(ROOT, "lib", "site-files.generated.json"), JSON.stringify(sizes) + "\n");

console.info(
  `stage: public/ ready (site/, the Ask and account loaders, ${Object.keys(sizes).length} files; ${Object.keys(works).length} Library works; ${stamped} asset addresses stamped)`,
);
