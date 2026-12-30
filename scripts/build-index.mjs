// What Virgil may cite: the text of the site's own pages (site/*.html) and of
// docs/*.md, cut into passages that each know the page and the anchor they
// came from. Written to lib/ask/index.generated.json at build time; the server
// ranks these passages for a question (lib/ask/retrieve.ts) and never reads
// anything else about Tlonix.
//
//   node scripts/build-index.mjs
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { logPage, readEntries } from "./lib/log.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** A passage is about this long; a section longer than MAX is cut at a line. */
const MAX = 1100;
const MIN = 40;

const DROP = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "SVG",
  "CANVAS",
  "NAV",
  "AUDIO",
  "VIDEO",
  "IFRAME",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "BUTTON",
  "FORM",
]);
const BLOCK = new Set([
  "P",
  "LI",
  "DT",
  "DD",
  "TR",
  "SUMMARY",
  "FIGCAPTION",
  "BLOCKQUOTE",
  "PRE",
  "DIV",
  "SECTION",
  "ARTICLE",
  "DETAILS",
  "TABLE",
  "UL",
  "OL",
  "DL",
  "HEADER",
  "FOOTER",
  "ASIDE",
  "FIGURE",
  "BR",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
]);
const HEADING = /^H[1-4]$/;
// An element whose id is a place a link can land on. A heading inside a
// section that has an id of its own defers to the section.
const LANDMARK = new Set(["SECTION", "ARTICLE", "DETAILS", "DT", "LI", "H2", "H3", "H4"]);

const squash = (s) => s.replace(/\s+/g, " ").trim();

/**
 * An element's words, with a space where one element ends and the next begins ("8" "Threat model").
 * In a heading a button counts: a Library entry's title is the button that opens it.
 */
function textOf(node, inHeading = false) {
  if (!node) return "";
  const parts = [];
  const visit = (n) => {
    if (n.nodeType === 3) parts.push(n.textContent);
    else if (n.nodeType === 1) {
      const tag = n.tagName.toUpperCase();
      if (DROP.has(tag) && !(inHeading && tag === "BUTTON")) return;
      if (n.classList.contains("lib-id")) return; // a shelf mark, not a word
      for (const child of n.childNodes) visit(child);
      parts.push(" ");
    }
  };
  visit(node);
  return squash(parts.join(""));
}

/**
 * One page's passages: { page, anchor, title, heading, text }[].
 * `anchor` is an id that exists in the page, or null for the top of it.
 */
export function pageChunks(html, page) {
  const { document } = parseHTML(html);
  // The tab's title names the page ("Technology"); the h1 is a line of prose.
  const tabTitle = squash(document.querySelector("title")?.textContent ?? "");
  const title =
    tabTitle.replace(/\s*[·|–—-]\s*Tlonix\s*$/i, "").replace(/^Tlonix:.*$/i, "Home") ||
    textOf(document.querySelector("h1")) ||
    page;
  const root = document.querySelector("main") ?? document.body ?? document.documentElement;

  const chunks = [];
  let anchor = null;
  let heading = "";
  let lines = [];
  let line = "";

  const endLine = () => {
    const text = squash(line);
    line = "";
    if (text) lines.push(text);
  };
  const endChunk = () => {
    endLine();
    let buffer = [];
    let size = 0;
    const emit = () => {
      const text = buffer.join("\n");
      if (text.length >= MIN) chunks.push({ page, anchor, title, heading, text });
      buffer = [];
      size = 0;
    };
    for (const text of lines) {
      if (size + text.length > MAX && size >= MIN) emit();
      buffer.push(text);
      size += text.length + 1;
    }
    emit();
    lines = [];
  };

  const walk = (node) => {
    if (node.nodeType === 3) {
      line += node.textContent;
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toUpperCase();
    if (DROP.has(tag)) return;
    if (node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return;

    const block = BLOCK.has(tag);
    if (block) endLine();

    const id = node.getAttribute("id");
    const sectionOwnsIt =
      HEADING.test(tag) && node.parentElement?.closest("section[id], article[id]");
    if (id && LANDMARK.has(tag) && !sectionOwnsIt) {
      endChunk();
      anchor = id;
      if (!HEADING.test(tag)) heading = "";
    }
    if (HEADING.test(tag)) {
      // A heading opens a passage; its words lead it, so a question that uses
      // them finds it.
      if (!(id && LANDMARK.has(tag) && !sectionOwnsIt)) endChunk();
      heading = textOf(node, true);
      lines.push(heading);
      return;
    }

    // A table cell that names its column ("Status") says so in the text: the
    // pages carry what is real and what is planned in exactly such cells.
    if ((tag === "TD" || tag === "TH") && line.trim()) line += " | ";
    const key = tag === "TD" ? node.getAttribute("data-k") : null;
    if (key) line += `${key}: `;

    for (const child of node.childNodes) walk(child);
    if (block) endLine();
    else line += " ";
  };

  walk(root);
  endChunk();
  return chunks;
}

/** A markdown document's passages, one per `##` section. No page: nothing to link to. */
export function docChunks(markdown, doc) {
  const title = squash(/^#\s+(.+)$/m.exec(markdown)?.[1] ?? doc);
  const chunks = [];
  let heading = "";
  let lines = [];
  const emit = () => {
    const text = lines.join("\n").trim();
    if (text.length >= MIN) chunks.push({ page: null, doc, anchor: null, title, heading, text });
    lines = [];
  };
  for (const raw of markdown.split("\n")) {
    const h = /^#{1,3}\s+(.+)$/.exec(raw);
    if (h) {
      emit();
      heading = squash(h[1]);
      lines.push(heading);
      continue;
    }
    const text = squash(raw.replace(/[*_`>]/g, ""));
    if (!text) continue;
    if (lines.join("\n").length + text.length > MAX) emit();
    lines.push(text);
  }
  emit();
  return chunks;
}

export function buildIndex(root = ROOT) {
  const site = join(root, "site");
  const chunks = [];
  const pages = readdirSync(site)
    .filter((f) => f.endsWith(".html") && f !== "404.html")
    .sort();
  for (const page of pages) {
    const html = readFileSync(join(site, page), "utf8");
    chunks.push(
      ...pageChunks(page === "log.html" ? logPage(page, html, readEntries(site)) : html, page),
    );
  }
  const docsDir = join(root, "docs");
  const docs = existsSync(docsDir)
    ? readdirSync(docsDir)
        .filter((f) => f.endsWith(".md"))
        .sort()
    : [];
  for (const doc of docs)
    chunks.push(...docChunks(readFileSync(join(docsDir, doc), "utf8"), `docs/${doc}`));
  return {
    pages: pages.length,
    docs: docs.length,
    chunks: chunks.map((c, i) => ({ id: i, ...c })),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = buildIndex();
  if (index.chunks.length === 0) {
    console.error("build-index: no passages found in site/");
    process.exit(1);
  }
  writeFileSync(join(ROOT, "lib", "ask", "index.generated.json"), JSON.stringify(index) + "\n");
  console.info(
    `build-index: ${index.chunks.length} passages from ${index.pages} pages and ${index.docs} docs`,
  );
}
