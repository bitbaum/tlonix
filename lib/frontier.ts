import {
  arxivIdOf,
  newSince,
  snippet,
  titleKey,
  type Collected,
  type ScienceItem,
  type ScienceQuery,
} from "@bitbaum/sciencekit";
import { TOPICS } from "../scripts/lib/research-topics.mjs";

/**
 * The Frontier: new research on what Tlonix follows, as it is published.
 *
 * The topics are the Library watch's (scripts/lib/research-topics.mjs); the
 * searching, each source's pace and the relevance rules are
 * @bitbaum/sciencekit's. Nothing here is written by us or by a model: a
 * paper's title, authors, date and place are its source's record, and the
 * excerpt is the start of its own abstract. Nobody has read a paper before it
 * appears, and the page says so; what was read and chosen is the Library.
 *
 * The server keeps one list in memory and asks again when it is six hours
 * old, in the background: a visitor never waits for arXiv, and the visitor's
 * browser never talks to anyone but this site. Until the first answer, and
 * whenever the sources cannot be reached, the list is the one this release
 * was built with (site/data/frontier.json, written by scripts/frontier-seed.mjs).
 */

const DAY = 86_400_000;
/** How far back a paper may have been published. */
export const FRONTIER_DAYS = 30;
/** The most papers the page is given. */
export const MAX_PAPERS = 160;
/** The most of an abstract that is kept: nearly every abstract is whole within it. */
export const ABSTRACT_CHARS = 3_000;
/** Asked of each source for each topic. */
export const PER_TOPIC = 30;
/** sciencekit's `relevance`: a phrase in the title, or in the abstract with context in the title. */
export const MIN_SCORE = 3;
/** How old the list may be before the server asks again, and how soon after a failure. */
export const REFRESH_MS = 6 * 60 * 60 * 1000;
export const RETRY_MS = 30 * 60 * 1000;
/**
 * Places anyone can post to without a moderator or an editor: not on the page.
 * arXiv moderates and stays; a journal or a conference has editors.
 */
const UNMODERATED =
  /\b(zenodo|figshare|research square|osf preprints|preprints\.org|ssrn|techrxiv|authorea|qeios|researchgate|alphaxiv|knowledge commons|open collections)\b/i;

export interface FrontierPaper {
  /** The arXiv id, else the DOI, else a key made of the title: one paper, one id. */
  id: string;
  title: string;
  url: string;
  /** The first three, in the source's order. */
  authors: string[];
  /** How many authors follow those three. */
  moreAuthors: number;
  /** "arXiv", or the journal or conference as the source names it. */
  where: string;
  /** ISO day, as the source reports it. */
  publishedOn: string;
  /** Not peer reviewed. */
  preprint: boolean;
  /** Ids from scripts/lib/research-topics.mjs. */
  topics: string[];
  /** The start of the paper's own abstract; empty where the source gives none. */
  excerpt: string;
  /** The paper's own abstract, whole (cut at ABSTRACT_CHARS); absent where the source gives none. */
  abstract?: string;
}

export interface Frontier {
  /** When the sources were last asked. */
  updatedAt: string;
  papers: FrontierPaper[];
  /** Topics that could not be asked that time; their papers are the earlier ones. */
  missed: string[];
}

export interface Topic {
  id: string;
  name: string;
  query: ScienceQuery;
}

export const FRONTIER_TOPICS: readonly Topic[] = TOPICS;

const ISO_DAY = /^\d{4}-\d\d-\d\d/;

export function paperId(item: Pick<ScienceItem, "id" | "doi" | "url" | "title">): string {
  const arxiv = arxivIdOf(item);
  if (arxiv) return `arxiv:${arxiv}`;
  if (item.doi) return `doi:${item.doi.toLowerCase()}`;
  return `title:${titleKey(item.title)}`;
}

/** One source record as the page shows it, or null when it cannot be dated or linked. */
export function toPaper(item: ScienceItem, topic: string, now: Date): FrontierPaper | null {
  const day = item.publishedOn?.match(ISO_DAY)?.[0];
  if (!day || !item.title.trim() || !/^https:\/\//.test(item.url)) return null;
  // A date ahead of today is a journal's issue date, not news; one before the window is not new.
  const at = Date.parse(`${day}T00:00:00Z`);
  if (!(at <= now.getTime()) || at < now.getTime() - (FRONTIER_DAYS + 1) * DAY) return null;
  const arxiv = item.source === "arxiv" || /^arxiv\b/i.test(item.venue ?? "");
  // A paper is shown with where it appeared; one that names no place, or an unmoderated one, is left out.
  const where = arxiv ? "arXiv" : (item.venue?.replace(/\s+/g, " ").trim() ?? "");
  if (!where || UNMODERATED.test(where)) return null;
  const abstract = (item.abstract ?? "").replace(/\s+/g, " ").trim().slice(0, ABSTRACT_CHARS);
  return {
    id: paperId(item),
    title: item.title.replace(/\s+/g, " ").trim(),
    url: item.url,
    authors: item.authors.slice(0, 3),
    moreAuthors: Math.max(0, item.authors.length - 3),
    where,
    publishedOn: day,
    preprint: arxiv || item.kind === "preprint",
    topics: [topic],
    excerpt: item.abstract ? snippet(item.abstract, 280) : "",
    ...(abstract ? { abstract } : {}),
  };
}

/** Newest first; a paper found under two topics is one paper with both. */
export function merge(papers: FrontierPaper[]): FrontierPaper[] {
  const byId = new Map<string, FrontierPaper>();
  for (const paper of papers) {
    const held = byId.get(paper.id);
    if (!held) byId.set(paper.id, { ...paper, topics: [...paper.topics] });
    else for (const t of paper.topics) if (!held.topics.includes(t)) held.topics.push(t);
  }
  return [...byId.values()]
    .sort((a, b) =>
      a.publishedOn === b.publishedOn
        ? a.title.localeCompare(b.title, "en")
        : a.publishedOn < b.publishedOn
          ? 1
          : -1,
    )
    .slice(0, MAX_PAPERS);
}

export interface GatherDeps {
  now: () => Date;
  /** sciencekit's `newSince`, or a stand-in. */
  search: (query: ScienceQuery, since: Date, topic: Topic) => Promise<Collected>;
  topics?: readonly Topic[];
}

/**
 * Asks every topic and returns the new list. A topic whose sources could not
 * be reached keeps the papers it had in `previous`, as long as they are still
 * within the window; if no topic could be asked, the answer is null and the
 * caller keeps what it has.
 */
export async function gather(
  deps: GatherDeps,
  previous: Frontier | null,
): Promise<Frontier | null> {
  const now = deps.now();
  const since = new Date(now.getTime() - FRONTIER_DAYS * DAY);
  const topics = deps.topics ?? FRONTIER_TOPICS;
  const found: FrontierPaper[] = [];
  const missed: string[] = [];
  for (const topic of topics) {
    let result: Collected;
    try {
      result = await deps.search(topic.query, since, topic);
    } catch {
      missed.push(topic.id);
      continue;
    }
    // Nothing from any source, and a source said why: not asked, as far as we know.
    if (result.items.length === 0 && result.failed.length > 0) {
      missed.push(topic.id);
      continue;
    }
    for (const item of result.items) {
      const paper = toPaper(item, topic.id, now);
      if (paper) found.push(paper);
    }
  }
  if (missed.length === topics.length) return null;
  const floor = since.toISOString().slice(0, 10);
  const kept = (previous?.papers ?? [])
    .map((p) => ({ ...p, topics: p.topics.filter((t) => missed.includes(t)) }))
    .filter((p) => p.topics.length > 0 && p.publishedOn >= floor);
  return { updatedAt: now.toISOString(), papers: merge([...found, ...kept]), missed };
}

type Env = Record<string, string | undefined>;

/**
 * Does this server ask the sources itself. Only a deployed one: not a
 * development server, not a build under test (CI), and not when the owner
 * sets TLONIX_FRONTIER=off. Otherwise the list stays the one it was built with.
 */
export function frontierLive(env: Env = process.env): boolean {
  if (/^(0|false|off|no)$/i.test(env.TLONIX_FRONTIER?.trim() ?? "")) return false;
  return env.NODE_ENV === "production" && !env.CI;
}

export function defaultSearch(env: Env = process.env): GatherDeps["search"] {
  return (query, since) =>
    newSince(query, since, {
      contact: env.LIBRARY_WATCH_CONTACT || "https://github.com/bitbaum/tlonix",
      name: "Tlonix frontier",
      apiKey: env.OPENALEX_API_KEY || undefined,
      limit: PER_TOPIC,
      minRelevance: MIN_SCORE,
    });
}

export interface FrontierDeps extends GatherDeps {
  /** The list this release was built with. */
  seed: () => Frontier;
  live: boolean;
}

/** One list, kept in memory, renewed in the background when it is old. */
export function createFrontier(deps: FrontierDeps) {
  let data: Frontier | null = null;
  let askedAt = 0;
  let running: Promise<void> | null = null;

  const renew = async () => {
    const started = deps.now().getTime();
    try {
      const next = await gather(deps, data);
      if (next) {
        data = next;
        askedAt = started;
        return;
      }
    } catch {
      /* keep what there is */
    }
    askedAt = started - REFRESH_MS + RETRY_MS;
  };

  return {
    /** What there is now; never waits for a source. */
    current(): Frontier {
      data ??= deps.seed();
      if (deps.live && !running && deps.now().getTime() - askedAt >= REFRESH_MS) {
        running = renew().finally(() => {
          running = null;
        });
      }
      return data;
    },
    /** For a test: the renewal in flight, if any. */
    settled: () => running ?? Promise.resolve(),
  };
}
