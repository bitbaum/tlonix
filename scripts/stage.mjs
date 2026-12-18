// Stage what Next serves as files. public/ is generated, never edited:
//
//   public/                          site/, copied as it is (the website)
//   public/ask/loader.js             client/ask-loader.js (opens the Ask panel)
//   lib/site-files.generated.json    the size of every file above, by address
//
// The website stays in site/ so refreshing it is still "replace site/". Next
// serves public/ with its own file server; deploy.sh (loki scripts/hetzner)
// copies public/ next to the standalone server.js.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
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
for (const taken of ["ask", "api", "signup", "_next"]) {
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

console.info(`stage: public/ ready (site/ and the Ask loader, ${Object.keys(sizes).length} files)`);
