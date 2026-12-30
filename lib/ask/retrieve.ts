import generated from "./index.generated.json";
import { pageKey } from "./starters";

/**
 * Finding the passages a question is about.
 *
 * The passages are the site's own pages, cut up at build time
 * (scripts/build-index.mjs). Ranking is BM25 over their words, in memory: a
 * couple of hundred passages need no vector service and no network call, so
 * finding costs nothing and can answer even when no model does.
 *
 * Not @bitbaum/searchkit: that ranks NAMES against what somebody typed into a
 * search box (typo budgets, prefixes). This ranks paragraphs against a
 * question for a model to read, which is term weighting, not name matching.
 */
export interface Passage {
  id: number;
  /** The page's file in site/ ("technology.html"), or null for a repo document. */
  page: string | null;
  /** The repo document ("docs/privacy.md") when there is no page. */
  doc?: string;
  /** An id that exists in the page, or null for its top. */
  anchor: string | null;
  title: string;
  heading: string;
  text: string;
}

export interface Hit extends Passage {
  score: number;
}

export interface AskIndex {
  pages: number;
  docs: number;
  chunks: Passage[];
}

const STOP = new Set(
  (
    "a an and are as at be been but by can could did do does for from had has have how i if in into is it " +
    "its me my of on or our so than that the their them then there these they this to was we were what " +
    "when where which who why will with would you your about tell explain please mean means " +
    "happen happens happened something anything everything thing things get gets got just also " +
    "use uses used using not no yes"
  ).split(" "),
);

/**
 * A word's stem, roughly: enough that "updating", "updated" and "updates" meet
 * "update", and "planned" meets "plan". It only has to be the same on both
 * sides (the pages and the question), not correct.
 */
export function stem(word: string): string {
  let w = word;
  if (w.length <= 3 || /^\d/.test(w)) return w;
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith("sses")) w = w.slice(0, -2);
  else if (w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  if (w.length > 3 && /([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** The words of a text that carry meaning: lower-cased, accents folded, stemmed. */
export function tokenize(text: string): string[] {
  const words =
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z0-9]+/g) ?? [];
  return words.filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
}

/**
 * What a visitor says, and what the pages call it. A question about something
 * that "broke" is a question about rolling back; one about "money" is about
 * price. Added to the question's words only, never to the pages'.
 */
const ALSO: Record<string, string[]> = {};
for (const [said, written] of [
  [
    "break broke broken breaking fail fails failed wrong crash crashed undo revert restore rollback",
    "rollback roll generation",
  ],
  ["cost costs price prices pricing pay paid money free fee", "cost price free"],
  ["delete remove erase unsubscribe", "delete remove"],
  ["weak old slow light lightweight low ram cpu memory laptop", "light still calm weak memory"],
  [
    "compare comparison versus vs macos windows ubuntu arch fedora silverblue",
    "compare macos windows ubuntu",
  ],
  [
    "model models llm openai claude gemini ollama local provider api",
    "model local ollama key provider",
  ],
  [
    "safety safetyism guardrail guardrails singularity alignment optimist",
    "safety answer singularity",
  ],
  // A key is one on the keyboard until somebody says "API key".
  ["key keys keyboard shortcut shortcuts hotkey press", "key meta"],
  ["check checks diagnose compatible supported", "check doctor"],
  ["iso usb flash image installer install", "install iso image"],
] as const) {
  for (const word of said.split(" ")) ALSO[stem(word)] = written.split(" ").map(stem);
}

/** The question's words, with what the pages call the same thing. */
export function queryTerms(query: string): string[] {
  const terms = new Set<string>();
  for (const term of tokenize(query)) {
    terms.add(term);
    for (const other of ALSO[term] ?? []) terms.add(other);
  }
  return [...terms];
}

const K1 = 1.4;
const B = 0.75;
/** A passage's heading says what it is about: its words count this many times. */
const HEADING_WEIGHT = 3;
/** No more than this many passages from one page, so an answer can draw on several. */
const PER_PAGE = 3;

export function createRetriever(passages: readonly Passage[]) {
  const docs = passages.map((passage) => {
    const tf = new Map<string, number>();
    let length = 0;
    const add = (text: string, weight: number) => {
      for (const term of tokenize(text)) {
        tf.set(term, (tf.get(term) ?? 0) + weight);
        length += weight;
      }
    };
    add(passage.text, 1);
    add(passage.heading, HEADING_WEIGHT - 1); // the heading is the text's first line already
    add(passage.title, 1);
    // An anchor is the page's own one-word name for the section (#pricing).
    if (passage.anchor) add(passage.anchor.replace(/[-_]/g, " "), 2);
    return { passage, tf, length };
  });
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of doc.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(1, docs.length);

  return function search(query: string, limit = 5): Hit[] {
    const terms = queryTerms(query).filter((term) => df.has(term));
    if (terms.length === 0) return [];
    const scored: Hit[] = [];
    for (const doc of docs) {
      let score = 0;
      for (const term of terms) {
        const f = doc.tf.get(term);
        if (!f) continue;
        const n = df.get(term) ?? 0;
        const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
        score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * doc.length) / average));
      }
      if (score > 0) scored.push({ ...doc.passage, score });
    }
    scored.sort((a, b) => b.score - a.score || a.id - b.id);
    const perPage = new Map<string, number>();
    const hits: Hit[] = [];
    for (const hit of scored) {
      const key = hit.page ?? hit.doc ?? "";
      const taken = perPage.get(key) ?? 0;
      if (taken >= PER_PAGE) continue;
      perPage.set(key, taken + 1);
      hits.push(hit);
      if (hits.length >= limit) break;
    }
    return hits;
  };
}

export const INDEX = generated as unknown as AskIndex;

export type Search = (query: string, limit?: number) => Hit[];

/** Search over what this build was made with. */
export const search: Search = createRetriever(INDEX.chunks);

const ofPage = new Map<string, { chunks: Passage[]; search: Search }>();
function onPage(page: string) {
  let held = ofPage.get(page);
  if (!held) {
    const chunks = INDEX.chunks.filter((chunk) => chunk.page === page);
    if (chunks.length === 0) return null; // not a page of the site: nothing to keep
    held = { chunks, search: createRetriever(chunks) };
    ofPage.set(page, held);
  }
  return held;
}

/** The passages of the page the visitor is reading that fit the question; without a question, its first ones. */
export function passagesForRoute(
  route: string | null | undefined,
  limit = 3,
  question = "",
): Hit[] {
  const held = route ? onPage(pageKey(route)) : null;
  if (!held) return [];
  if (question) return held.search(question, limit);
  return held.chunks.slice(0, limit).map((chunk) => ({ ...chunk, score: 0.1 }));
}

/** How many passages an answer is written from. */
const HITS = 5;

/**
 * What an answer is written from: the best of the whole site, and among it the
 * two best of the page the visitor is on. "What data leaves my computer?" asked
 * on the sky's page is about the sky.
 */
export function passagesFor(question: string, route: string | undefined, find: Search): Hit[] {
  const hits = find(question, HITS);
  if (!route) return hits;
  const page = pageKey(route);
  const missing = 2 - hits.filter((hit) => hit.page === page).length;
  if (missing > 0) {
    const have = new Set(hits.map((hit) => hit.id));
    const own = passagesForRoute(route, 2, question).filter((hit) => !have.has(hit.id));
    const add = own.slice(0, missing);
    // They take the places of the weakest from elsewhere, never of the page's own.
    for (let i = hits.length - 1; i >= 0 && hits.length + add.length > HITS; i--) {
      if (hits[i]?.page !== page) hits.splice(i, 1);
    }
    hits.push(...add);
  }
  if (hits.length > 2) return hits;
  const have = new Set(hits.map((hit) => hit.id));
  return [...hits, ...passagesForRoute(route, 3).filter((hit) => !have.has(hit.id))].slice(0, 3);
}

/** Where a passage is on the site: the exact page and anchor. null for a repo document. */
export function passageHref(passage: Pick<Passage, "page" | "anchor">): string | null {
  if (!passage.page) return null;
  const path = passage.page === "index.html" ? "/" : `/${passage.page}`;
  return passage.anchor ? `${path}#${passage.anchor}` : path;
}
