import { politeGet } from "@bitbaum/sciencekit";
import type { FrontierPaper } from "./frontier";

/**
 * A Frontier paper's own words, for a reader who asks about it instead of
 * reading it (POST /api/ask with `paper`).
 *
 * Every paper has its abstract (lib/frontier.ts keeps it). A paper on arXiv
 * usually has a web edition too (arxiv.org/html/<id>, made from its LaTeX),
 * and then the text is the paper itself, without its reference list. The
 * address is built here from an id of our own list: nothing a visitor sends
 * decides which page this server fetches.
 *
 * arXiv is asked at sciencekit's pace, once per paper: the text is kept in
 * memory for a day. A fetch that takes too long does not hold the answer up;
 * it finishes behind it and the next question has the whole paper.
 */

/** The most of a paper the model is given. */
export const PAPER_CHARS = 24_000;
/** A web edition shorter than this is an error page or a stub, not a paper. */
const MIN_FULL_CHARS = 2_000;
const KEEP_MS = 24 * 60 * 60 * 1000;
const MISS_MS = 60 * 60 * 1000;
const MAX_KEPT = 48;
const MAX_HTML_BYTES = 6_000_000;

export interface PaperText {
  paper: FrontierPaper;
  text: string;
  /** The paper itself was read, not only its abstract. */
  full: boolean;
}

const ARXIV_ID = /^arxiv:(\d{4}\.\d{4,5})(?:v\d+)?$/;

export function arxivHtmlUrl(id: string): string | null {
  const found = ARXIV_ID.exec(id);
  return found ? `https://arxiv.org/html/${found[1]}` : null;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? " ";
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 31 && code < 0x110000 ? String.fromCodePoint(code) : " ";
  });
}

function until(text: string, pattern: RegExp, to: string): string {
  let before: string;
  do {
    before = text;
    text = text.replace(pattern, to);
  } while (text !== before);
  return text;
}

/** arXiv's web edition as plain text: the article, formulas as their LaTeX, no reference list. */
export function paperPlainText(html: string): string {
  const start = html.search(/<article\b/i);
  let body = start >= 0 ? html.slice(start) : html;
  const end = body.search(/<\/article>/i);
  if (end >= 0) body = body.slice(0, end);
  const references = body.search(/<section\b[^>]*class="[^"]*\bltx_bibliography\b/i);
  if (references >= 0) body = body.slice(0, references);
  // Each pattern is applied until nothing is left of it: one pass over "<scr<script></script>ipt>" leaves a tag behind.
  let text = body;
  text = until(text, /<(script|style|svg|annotation-xml|button|nav)\b[\s\S]*?<\/\1>/gi, " ");
  text = until(text, /<math\b[^>]*?\balttext="([^"]*)"[^>]*>[\s\S]*?<\/math>/gi, " $1 ");
  text = until(text, /<math\b[\s\S]*?<\/math>/gi, " ");
  text = until(text, /<\/(p|div|section|h[1-6]|li|tr|figcaption|blockquote)>|<br\s*\/?>/gi, "\n");
  text = until(text, /<[^>]*>/g, "");
  return decode(text)
    .replace(/[ \t\f\v\u00a0]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
}

/** A long paper keeps its beginning (what and how) and its end (what was found). */
export function fitPaper(text: string, max = PAPER_CHARS): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.7);
  return `${text.slice(0, head)}\n[… the middle of the paper is left out here …]\n${text.slice(text.length - (max - head))}`;
}

export interface PaperDeps {
  /** The page at this address as text, or null when there is none. */
  get: (url: string, signal: AbortSignal) => Promise<string | null>;
  now: () => number;
  /** How long an answer waits for arXiv before it goes on with the abstract. */
  waitMs: number;
}

export function defaultGet(
  env: Record<string, string | undefined> = process.env,
): PaperDeps["get"] {
  return async (url, signal) => {
    const res = await politeGet("arxiv", url, {
      contact: env.LIBRARY_WATCH_CONTACT || "https://github.com/bitbaum/tlonix",
      name: "Tlonix frontier",
      tries: 1,
      timeoutMs: 20_000,
      signal,
    });
    if (!res.ok) return null;
    if (Number(res.headers.get("content-length") ?? 0) > MAX_HTML_BYTES) return null;
    const html = await res.text();
    return html.length > MAX_HTML_BYTES ? null : html;
  };
}

export function createPaperReader(deps: PaperDeps) {
  const kept = new Map<string, { at: number; text: string | null }>();
  const running = new Map<string, Promise<string | null>>();

  const fetchFull = (id: string, url: string): Promise<string | null> => {
    const held = running.get(id);
    if (held) return held;
    const work = deps
      .get(url, new AbortController().signal)
      .then((html) => {
        const text = html ? paperPlainText(html) : "";
        return text.length >= MIN_FULL_CHARS ? fitPaper(text) : null;
      })
      .catch(() => null)
      .then((text) => {
        kept.delete(id);
        kept.set(id, { at: deps.now(), text });
        while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value as string);
        running.delete(id);
        return text;
      });
    running.set(id, work);
    return work;
  };

  return {
    async read(paper: FrontierPaper): Promise<PaperText> {
      const abstract = (paper.abstract || paper.excerpt || "").trim();
      const fallback: PaperText = { paper, text: abstract, full: false };
      const url = arxivHtmlUrl(paper.id);
      if (!url) return fallback;
      const held = kept.get(paper.id);
      if (held && deps.now() - held.at < (held.text ? KEEP_MS : MISS_MS)) {
        return held.text ? { paper, text: held.text, full: true } : fallback;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), deps.waitMs);
      });
      const text = await Promise.race([fetchFull(paper.id, url), late]);
      clearTimeout(timer);
      return text ? { paper, text, full: true } : fallback;
    },
    /** For a test: the fetches still in flight. */
    settled: () => Promise.all(running.values()),
  };
}
