// A report: one page in the person's Documents, made to be read, printed or
// sent. It is a single file without scripts, and it asks nobody for anything
// when it is opened. What the model wrote is only ever text (chatkit's parser);
// only the pages it really read are links.

import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseBlocks, parseInline } from "../shared/markdown.mjs";

const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function html({ title, text, sources, day, lang = "en" }) {
  const number = new Map(sources.map((s, i) => [s.url, i + 1]));
  const known = (href) => {
    try {
      const u = new URL(href);
      u.hash = "";
      return number.has(u.href) ? u.href : null;
    } catch {
      return null;
    }
  };
  // [1] in the text leads to the first source.
  const refs = (t) => esc(t).replace(/ ?\[(\d{1,2})\]/g, (m, n) => (n >= 1 && n <= sources.length ? `<sup><a href="#s${+n}">${+n}</a></sup>` : m));
  const inline = (t) =>
    parseInline(t)
      .map((s) => {
        if (s.kind === "strong") return `<strong>${refs(s.text)}</strong>`;
        if (s.kind === "em") return `<em>${refs(s.text)}</em>`;
        if (s.kind === "code") return `<code>${esc(s.text)}</code>`;
        if (s.kind === "link") return known(s.href) ? `<a href="${esc(known(s.href))}" rel="noreferrer">${esc(s.text)}</a>` : esc(s.text);
        if (s.kind === "image") return esc(s.alt);
        if (s.kind === "cite") return esc(`[${s.ids.join(", ")}]`);
        return refs(s.text);
      })
      .join("");
  const items = (list) => list.map((i) => `<li>${inline(i.text)}${i.children?.length ? `<ul>${items(i.children)}</ul>` : ""}</li>`).join("");
  const block = (b) => {
    if (b.kind === "h") return `<h${b.level - top + 2}>${inline(b.text)}</h${b.level - top + 2}>`;
    if (b.kind === "ul") return `<ul>${items(b.items)}</ul>`;
    if (b.kind === "ol") return `<ol start="${Number(b.start) || 1}">${items(b.items)}</ol>`;
    if (b.kind === "code") return `<pre>${esc(b.code)}</pre>`;
    if (b.kind === "quote" || b.kind === "alert") return `<blockquote>${inline(b.text)}</blockquote>`;
    if (b.kind === "hr") return "<hr>";
    if (b.kind === "table") return `<div class="t"><table><thead><tr>${b.head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    return `<p>${inline(b.text)}</p>`;
  };
  // The title stands above already.
  const blocks = parseBlocks(text).filter((b, i) => !(i === 0 && b.kind === "h" && b.text.trim() === title.trim()));
  const top = Math.min(3, ...blocks.filter((b) => b.kind === "h").map((b) => b.level));
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${esc(title)}</title>
<style>
:root { --ground: #0b0b0c; --text: #ededf0; --quiet: #a3a3ad; --line: #2a2a2f; --accent: #e8c07a; color-scheme: dark; }
@media (prefers-color-scheme: light) { :root { --ground: #fbfaf7; --text: #1b1b1e; --quiet: #63636b; --line: #dedbd3; --accent: #8a5f14; color-scheme: light; } }
@media print { :root { --ground: #fff; --text: #000; --quiet: #444; --line: #bbb; --accent: #000; color-scheme: light; } main { padding: 0 !important; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--ground); color: var(--text); font: 18px/1.65 Inter, system-ui, sans-serif; }
main { max-width: 44rem; margin: 0 auto; padding: 5rem 1.25rem 6rem; overflow-wrap: anywhere; }
h1, h2, h3, h4 { font-family: Cormorant, Georgia, serif; font-weight: 500; line-height: 1.15; text-wrap: balance; }
h1 { font-size: clamp(2.2rem, 7vw, 3.4rem); margin: 0 0 .6rem; }
h2 { font-size: 1.9rem; margin: 3rem 0 .6rem; } h3 { font-size: 1.45rem; margin: 2.2rem 0 .4rem; } h4 { font-size: 1.2rem; }
.by { color: var(--quiet); margin: 0 0 3rem; font-size: .95rem; }
a { color: var(--accent); text-underline-offset: .2em; } sup { line-height: 0; } sup a { text-decoration: none; padding: 0 .15em; }
li { margin: .35rem 0; } hr { border: 0; border-top: 1px solid var(--line); margin: 2.5rem 0; }
blockquote { margin: 1.5rem 0; padding-left: 1.2rem; border-left: 2px solid var(--accent); color: var(--quiet); }
.t { overflow-x: auto; margin: 1.5rem 0; } table { border-collapse: collapse; width: 100%; font-size: .95rem; font-variant-numeric: tabular-nums; }
th, td { text-align: left; vertical-align: top; padding: .6rem .8rem .6rem 0; border-bottom: 1px solid var(--line); overflow-wrap: normal; } th { color: var(--quiet); font-weight: 500; }
pre { overflow-x: auto; border: 1px solid var(--line); padding: 1rem; font-size: .85rem; }
.s { font-size: .95rem; } .s li { color: var(--quiet); } .s li:target { color: var(--text); }
</style>
</head>
<body><main>
<h1>${esc(title)}</h1>
<p class="by">Written by an AI on ${esc(day)}, from ${sources.length === 1 ? "one page" : `${sources.length} pages`} it read. It can be wrong: check what matters.</p>
${blocks.map(block).join("\n")}
<h2>Sources</h2>
<ol class="s">${sources.map((s, i) => `<li id="s${i + 1}"><a href="${esc(s.url)}" rel="noreferrer">${esc(s.title)}</a><br>${esc(new URL(s.url).host)}</li>`).join("")}</ol>
</main></body>
</html>
`;
}

/** Writes it; never over a file that is there. Answers its path. */
export async function writeReport({ title, text, sources, dir, now = new Date(), lang }) {
  const t = String(title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const body = String(text ?? "").trim();
  if (t.length < 3) throw new Error("a report needs a title");
  if (body.length < 200) throw new Error("that is short enough to say; a report is for more");
  if (body.length > 60_000) throw new Error("too long: at most 60,000 characters");
  const base = t.replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Report";
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const page = html({ title: t, text: body, sources, day, lang });
  await mkdir(dir, { recursive: true });
  for (let n = 1; ; n++) {
    const file = join(dir, `${day} ${base}${n > 1 ? ` ${n}` : ""}.html`);
    try {
      await writeFile(file, page, { flag: "wx" });
      return file;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
}

/** The person's own Documents folder, as the desktop knows it. */
export async function reportsDir(run) {
  const d = (await run("xdg-user-dir", ["DOCUMENTS"]).catch(() => "")).trim();
  return join(d.startsWith("/") && d !== homedir() ? d : join(homedir(), "Documents"), "Virgil");
}
