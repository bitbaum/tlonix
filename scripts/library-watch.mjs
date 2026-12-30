// The Library's weekly watch: new papers for each shelf, proposed in ONE GitHub
// issue per week ("Library: new papers, week N of YYYY"), newest and most cited
// listed apart, anything already in the Library skipped. It never edits the
// site: a person or an agent curates from the issue into site/library.html.
//
//   node scripts/library-watch.mjs             # open or update this week's issue
//   node scripts/library-watch.mjs --dry-run   # print the issue, touch nothing
//
// Run weekly by .github/workflows/library-watch.yml. The searching, the pace
// (arXiv one request per 3 s, OpenAlex's polite pool), relevance and the merge
// across sources are @bitbaum/sciencekit's; what is searched is TOPICS in
// scripts/lib/research-topics.mjs, the list the Frontier page shows too.
// Who is asking: LIBRARY_WATCH_CONTACT if the repository sets one, else this
// repository's address; no personal address is written here. OPENALEX_API_KEY,
// if set, gives the job its own OpenAlex allowance.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { arxivIdOf, newSince, relevance, snippet, titleKey } from "@bitbaum/sciencekit";
import { parseHTML } from "linkedom";
import { TOPICS } from "./lib/research-topics.mjs";

/** The Library's weekly watch asks every topic: the list is one, with the Frontier page. */
export const SHELVES = TOPICS;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DAY = 86_400_000;

/** New = submitted or published in the last week; most cited = over the last year. */
export const NEW_DAYS = 7;
export const CITED_DAYS = 365;
export const MAX_NEW = 8;
export const MAX_CITED = 5;
/**
 * A candidate must score 3 by sciencekit's `relevance`: a phrase in its title,
 * or a phrase in its abstract and context words in its title. 2 (the package's
 * floor) let a week's list fill with papers that mention a phrase once.
 */
export const MIN_SCORE = 3;
/** Deposit services anyone can post to unmoderated; listed after everything else. */
const UNMODERATED = /\bzenodo\b|\bfigshare\b/i;

/** What the Library already holds: arXiv ids, DOIs and title keys of every entry. */
export function libraryHoldings(html) {
  const { document } = parseHTML(html);
  const held = { arxiv: new Set(), doi: new Set(), title: new Set(), entries: 0 };
  for (const entry of document.querySelectorAll("article.lib-entry")) {
    held.entries += 1;
    const cite = entry.querySelector("cite")?.textContent?.trim();
    if (cite) held.title.add(titleKey(cite));
    for (const a of entry.querySelectorAll("a[href]")) {
      const url = a.getAttribute("href") ?? "";
      const arxiv = arxivIdOf({ id: "", doi: null, url });
      if (arxiv) held.arxiv.add(arxiv);
      const doi = url.match(/doi\.org\/(10\.[^?#\s]+)/i)?.[1];
      if (doi) {
        const clean = decodeURIComponent(doi).toLowerCase();
        held.doi.add(clean);
        const viaDoi = arxivIdOf({ id: "", doi: clean, url: "" });
        if (viaDoi) held.arxiv.add(viaDoi);
      }
    }
  }
  return held;
}

export function isHeld(item, held) {
  const arxiv = arxivIdOf(item);
  return (
    (arxiv !== null && held.arxiv.has(arxiv)) ||
    (item.doi !== null && held.doi.has(item.doi.toLowerCase())) ||
    held.title.has(titleKey(item.title))
  );
}

/** ISO 8601 week number and its year. */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return { week: Math.ceil(((d.getTime() - yearStart) / DAY + 1) / 7), year: d.getUTCFullYear() };
}

export function issueTitle(now) {
  const { week, year } = isoWeek(now);
  return `Library: new papers, week ${week} of ${year}`;
}

const md = (text) => text.replace(/([\\[\]*_`<>|])/g, "\\$1");

function where(item) {
  const arxiv = arxivIdOf(item);
  if (item.source === "arxiv") return `arXiv:${arxiv}`;
  const venue = item.venue ? md(item.venue) : "venue not given";
  return arxiv && !/arxiv/i.test(item.venue ?? "") ? `${venue}, arXiv:${arxiv}` : venue;
}

function byline(authors) {
  if (authors.length === 0) return "authors not given";
  const names = authors.slice(0, 3).map(md).join(", ");
  return authors.length > 3 ? `${names} et al.` : names;
}

export function candidateLine(item, excerptLength = 200) {
  const cited = item.citations === null ? "citations not counted" : `cited ${item.citations}`;
  const excerpt =
    item.abstract && excerptLength ? `\n  > ${md(snippet(item.abstract, excerptLength))}` : "";
  return `- [ ] **[${md(item.title)}](${item.url})** — ${byline(item.authors)} · ${where(item)} · ${item.publishedOn ?? "date not given"} · ${cited}${excerpt}`;
}

/** How a new candidate ranks: relevance, less for an unmoderated deposit. */
export function rank(item, query) {
  return relevance(item, query).score - (UNMODERATED.test(item.venue ?? "") ? 2 : 0);
}

/**
 * One shelf's two lists, each without what the Library holds: the newest by
 * rank and then date, the most cited by citations, without what is newest.
 */
export function shelfLists(recent, cited, held, query) {
  const fresh = recent
    .filter((i) => !isHeld(i, held))
    .map((item, order) => ({ item, order, score: rank(item, query) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ item }) => item)
    .slice(0, MAX_NEW);
  const freshKeys = new Set(fresh.map((i) => titleKey(i.title)));
  const top = cited
    .filter((i) => !isHeld(i, held) && !freshKeys.has(titleKey(i.title)))
    .slice(0, MAX_CITED);
  const skipped =
    recent.filter((i) => isHeld(i, held)).length + cited.filter((i) => isHeld(i, held)).length;
  return { fresh, top, skipped };
}

/** GitHub refuses a longer issue (65,536 characters); some room is left. */
const MAX_BODY = 65_000;

/**
 * The week's report, as long as GitHub takes it. Too long, it first loses
 * excerpts, then the last entries of each list, and says so: with fifteen
 * shelves it grew past the limit on 2026-12-28 and that week had no report.
 */
export function issueBody(report, max = MAX_BODY) {
  let body = "";
  for (const [excerpt, each] of [
    [200, Infinity],
    [100, Infinity],
    [0, Infinity],
    [0, 4],
    [0, 2],
    [0, 1],
  ]) {
    body = draft(report, excerpt, each);
    if (body.length <= max) break;
  }
  return body;
}

function draft({ now, results, held, failed }, excerpt, each) {
  const line = (item) => candidateLine(item, excerpt);
  const from = new Date(now.getTime() - NEW_DAYS * DAY).toISOString().slice(0, 10);
  const year = new Date(now.getTime() - CITED_DAYS * DAY).toISOString().slice(0, 10);
  const lines = [
    `Candidates for the [Library](https://tlonix.com/library.html), found ${now.toISOString().slice(0, 10)} by \`scripts/library-watch.mjs\` in arXiv and OpenAlex. **Newest**: submitted or published since ${from}. **Most cited**: published since ${year}, by OpenAlex's citation count on the day. ${held.entries} Library entries were checked; anything already on a shelf is left out.`,
    "",
    "Nothing here is on the site. To add one: check it against its publisher, write the entry in `site/library.html` (and the translations), and tick it here. A preprint has not been peer reviewed.",
    "",
  ];
  if (excerpt < 200)
    lines.push(
      `> Shortened to fit GitHub: ${each === Infinity ? "excerpts are shorter or left out" : `no excerpts, and at most ${each} in each list`}.`,
      "",
    );
  if (failed.length) lines.push(`> Not reached this week: ${failed.map(md).join("; ")}.`, "");
  for (const { shelf, fresh, top, skipped } of results) {
    const label = shelf.shelf ? `shelf ${shelf.shelf}` : "no shelf yet";
    lines.push(`## ${shelf.name} (${label})`, "");
    lines.push(
      "**Newest**",
      "",
      ...(fresh.length ? fresh.slice(0, each).map(line) : ["Nothing new."]),
      "",
    );
    lines.push(
      "**Most cited**",
      "",
      ...(top.length ? top.slice(0, each).map(line) : ["Nothing to add."]),
      "",
    );
    if (skipped) lines.push(`<sub>${skipped} already in the Library, left out.</sub>`, "");
  }
  lines.push(
    "---",
    `<sub>Weekly, by .github/workflows/library-watch.yml. Searches are in \`TOPICS\` in scripts/lib/research-topics.mjs.</sub>`,
  );
  return lines.join("\n");
}

async function github(path, init = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
  });
  if (!res.ok)
    throw new Error(`GitHub ${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

/** Opens this week's issue, or replaces the body of the one already open for it. */
async function publish(title, body) {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo || !process.env.GITHUB_TOKEN)
    throw new Error("GITHUB_REPOSITORY and GITHUB_TOKEN are required");
  const issues = await github(`/repos/${repo}/issues?state=all&labels=library-watch&per_page=50`);
  const existing = issues.find((i) => i.title === title && !i.pull_request);
  if (existing) {
    await github(`/repos/${repo}/issues/${existing.number}`, {
      method: "PATCH",
      body: JSON.stringify({ body }),
    });
    return existing.html_url;
  }
  const created = await github(`/repos/${repo}/issues`, {
    method: "POST",
    body: JSON.stringify({ title, body, labels: ["library-watch"] }),
  });
  return created.html_url;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const now = new Date();
  const held = libraryHoldings(readFileSync(resolve(ROOT, "site/library.html"), "utf8"));
  const identity = {
    contact: process.env.LIBRARY_WATCH_CONTACT || "https://github.com/bitbaum/tlonix",
    name: "Tlonix library watch",
    // Unkeyed, OpenAlex shares one small daily budget per IP, and a runner's IP
    // is shared; the repository secret gives this job its own.
    apiKey: process.env.OPENALEX_API_KEY || undefined,
  };
  const results = [];
  const failed = [];
  for (const shelf of SHELVES) {
    const recent = await newSince(shelf.query, new Date(now.getTime() - NEW_DAYS * DAY), {
      ...identity,
      now,
      limit: 40,
      minRelevance: MIN_SCORE,
    });
    const cited = await newSince(shelf.query, new Date(now.getTime() - CITED_DAYS * DAY), {
      ...identity,
      now,
      order: "cited",
      limit: 25,
      minRelevance: MIN_SCORE,
    });
    failed.push(...[...recent.failed, ...cited.failed].map((f) => `${shelf.name}: ${f}`));
    const lists = shelfLists(recent.items, cited.items, held, shelf.query);
    results.push({ shelf, ...lists });
    console.info(
      `${shelf.name}: ${lists.fresh.length} new, ${lists.top.length} most cited, ${lists.skipped} held`,
    );
  }
  const title = issueTitle(now);
  const body = issueBody({ now, results, held, failed });
  if (dryRun) {
    console.log(`\n# ${title}\n\n${body}`);
    return;
  }
  console.info(`${title}: ${await publish(title, body)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
