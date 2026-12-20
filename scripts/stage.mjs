// Stage what Next serves as files. public/ is generated, never edited:
//
//   public/                          site/, copied as it is (the website)
//   public/ask/loader.js             client/ask-loader.js (opens the Ask panel)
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
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(ROOT, "site");
const PUBLIC = join(ROOT, "public");

if (!existsSync(join(SITE, "index.html"))) {
  console.error("stage: site/index.html is missing");
  process.exit(1);
}
// The app owns these paths; a site file there would be shadowed or would shadow.
// The portal adds account/ (its loader and the header frame), /me and /sign-in.
for (const taken of [
  "ask",
  "api",
  "signup",
  "_next",
  "account",
  "me",
  "me.html",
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
  // No dotfiles: nothing hidden in site/ is meant to be served.
  filter: (src) => !src.split(/[\\/]/).pop().startsWith("."),
});
mkdirSync(join(PUBLIC, "ask"), { recursive: true });
cpSync(join(ROOT, "client", "ask-loader.js"), join(PUBLIC, "ask", "loader.js"));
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
  `stage: public/ ready (site/, the Ask and account loaders, ${Object.keys(sizes).length} files; ${Object.keys(works).length} Library works)`,
);
