import generated from "./index.generated.json";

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
    "when where which who why will with would you your about tell explain please mean means"
  ).split(" "),
);

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** The words of a text that carry meaning, lower-cased, accents folded, plural folded. */
export function tokenize(text: string): string[] {
  const words =
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .match(/[a-z0-9]+/g) ?? [];
  return words.filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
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
    return { passage, tf, length };
  });
  const df = new Map<string, number>();
  for (const doc of docs) for (const term of doc.tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / Math.max(1, docs.length);

  return function search(query: string, limit = 5): Hit[] {
    const terms = [...new Set(tokenize(query))].filter((term) => df.has(term));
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

/** Where a passage is on the site: the exact page and anchor. null for a repo document. */
export function passageHref(passage: Pick<Passage, "page" | "anchor">): string | null {
  if (!passage.page) return null;
  const path = passage.page === "index.html" ? "/" : `/${passage.page}`;
  return passage.anchor ? `${path}#${passage.anchor}` : path;
}
