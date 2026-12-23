// Every place that links the one-file image (site pages, the install guide,
// docs/install.md) must name the same address, so a release cannot ship with
// one page still pointing at the last version. `node scripts/download-links.mjs <tag>`
// also fails unless that address is for <tag>; release-iso runs it first.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ISO =
  /https:\/\/pub-[0-9a-f]+\.r2\.dev\/([^/"'`\s)]+)\/(tlonix-[^"'`\s)]+?\.iso)(?=["'`\s)])/g;

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(html|js|md)$/.test(name)) out.push(p);
  }
  return out;
}

export function downloadLinks(root = ".") {
  const found = [];
  for (const f of [...files(join(root, "site")), join(root, "docs/install.md")]) {
    for (const m of readFileSync(f, "utf8").matchAll(ISO))
      found.push({ file: f, url: m[0], tag: m[1] });
  }
  return found;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const tag = process.argv[2];
  const links = downloadLinks();
  const urls = [...new Set(links.map((l) => l.url))];
  if (links.length === 0) throw new Error("no download link found in site/ or docs/install.md");
  if (urls.length > 1) {
    console.error(links.map((l) => `${l.file}: ${l.url}`).join("\n"));
    throw new Error(`download links disagree: ${urls.length} different addresses`);
  }
  if (tag && links[0].tag !== tag) {
    throw new Error(
      `the site downloads ${links[0].tag}, but this release is ${tag}: update the links first`,
    );
  }
  console.log(`${links.length} download links, all ${urls[0]}`);
}
