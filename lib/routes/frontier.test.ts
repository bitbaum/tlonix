import type { Collected, ScienceItem } from "@bitbaum/sciencekit";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FRONTIER_TOPICS,
  MAX_PAPERS,
  REFRESH_MS,
  RETRY_MS,
  createFrontier,
  frontierLive,
  gather,
  merge,
  toPaper,
  type Frontier,
  type FrontierPaper,
  type Topic,
} from "@/lib/frontier";
import {
  PAPER_CHARS,
  arxivHtmlUrl,
  createPaperReader,
  fitPaper,
  paperPlainText,
} from "@/lib/frontier-paper";
import seed from "@/site/data/frontier.json";
import { handleFrontier } from "./frontier";

const NOW = new Date("2026-12-26T12:00:00Z");

const item = (over: Partial<ScienceItem> = {}): ScienceItem => ({
  id: "arxiv:2612.01234",
  source: "arxiv",
  kind: "preprint",
  title: "Prompt injection in  tool-using agents",
  abstract: "We study prompt injection. ".repeat(30),
  authors: ["Ada One", "Ben Two", "Cy Three", "Di Four", "Ed Five"],
  venue: null,
  year: 2026,
  publishedOn: "2026-12-20",
  url: "https://arxiv.org/abs/2612.01234",
  doi: null,
  pdfUrl: null,
  citations: null,
  institutions: [],
  funder: null,
  programme: null,
  amount: null,
  currency: null,
  ...over,
});

const found = (items: ScienceItem[], failed: string[] = []): Collected =>
  ({ items, failed }) as Collected;

const topics: Topic[] = [
  { id: "one", name: "One", query: { phrases: ["one"] } },
  { id: "two", name: "Two", query: { phrases: ["two"] } },
];

describe("a paper on the Frontier", () => {
  it("is its source's record: three authors and how many follow, its place, the start of its abstract", () => {
    const paper = toPaper(item(), "one", NOW)!;
    expect(paper).toMatchObject({
      id: "arxiv:2612.01234",
      title: "Prompt injection in tool-using agents",
      authors: ["Ada One", "Ben Two", "Cy Three"],
      moreAuthors: 2,
      where: "arXiv",
      publishedOn: "2026-12-20",
      preprint: true,
      topics: ["one"],
    });
    expect(paper.excerpt.length).toBeLessThanOrEqual(281);
    expect(paper.excerpt.startsWith("We study prompt injection.")).toBe(true);
  });

  it("names the journal of a published paper and does not call it a preprint", () => {
    const paper = toPaper(
      item({
        id: "openalex:W1",
        source: "openalex",
        kind: "paper",
        venue: "Nature",
        doi: "10.1/X",
        url: "https://doi.org/10.1/X",
      }),
      "one",
      NOW,
    )!;
    expect(paper).toMatchObject({ id: "doi:10.1/x", where: "Nature", preprint: false });
  });

  it("is left out without a day, a title, a secure address or a place, from the future, or older than the window", () => {
    expect(toPaper(item({ publishedOn: null }), "one", NOW)).toBeNull();
    expect(toPaper(item({ title: "  " }), "one", NOW)).toBeNull();
    expect(toPaper(item({ url: "http://example.org/a" }), "one", NOW)).toBeNull();
    expect(toPaper(item({ source: "openalex", venue: null }), "one", NOW)).toBeNull();
    expect(toPaper(item({ publishedOn: "2027-01-15" }), "one", NOW)).toBeNull();
    expect(toPaper(item({ publishedOn: "2026-10-01" }), "one", NOW)).toBeNull();
  });

  it("is left out when it stands where anyone can post unmoderated", () => {
    for (const venue of [
      "Zenodo (CERN)",
      "Research Square",
      "OSF Preprints (OSF Preprints)",
      "alphaXiv",
    ])
      expect(toPaper(item({ source: "openalex", venue }), "one", NOW)).toBeNull();
  });
});

describe("the Frontier's list", () => {
  const paper = (over: Partial<FrontierPaper>): FrontierPaper => ({
    ...toPaper(item(), "one", NOW)!,
    ...over,
  });

  it("is newest first, and a paper found under two topics is one paper with both", () => {
    const list = merge([
      paper({ id: "a", publishedOn: "2026-12-01", title: "Old" }),
      paper({ id: "b", publishedOn: "2026-12-20", title: "New", topics: ["one"] }),
      paper({ id: "b", publishedOn: "2026-12-20", title: "New", topics: ["two"] }),
      paper({ id: "c", publishedOn: "2026-12-20", title: "Also new" }),
    ]);
    expect(list.map((p) => p.id)).toEqual(["c", "b", "a"]);
    expect(list[1]!.topics).toEqual(["one", "two"]);
  });

  it("holds no more than the page is given", () => {
    const many = Array.from({ length: MAX_PAPERS + 20 }, (_, i) => paper({ id: `p${i}` }));
    expect(merge(many)).toHaveLength(MAX_PAPERS);
  });

  it("asks every topic for the last thirty days", async () => {
    const asked: string[] = [];
    const list = await gather(
      {
        now: () => NOW,
        topics,
        search: async (_query, since, topic) => {
          asked.push(`${topic.id} ${since.toISOString().slice(0, 10)}`);
          return found([item()]);
        },
      },
      null,
    );
    expect(asked).toEqual(["one 2026-11-26", "two 2026-11-26"]);
    expect(list).toMatchObject({ updatedAt: NOW.toISOString(), missed: [] });
    expect(list!.papers).toHaveLength(1);
    expect(list!.papers[0]!.topics).toEqual(["one", "two"]);
  });

  it("keeps a topic's earlier papers when its sources cannot be reached, and says which topic", async () => {
    const earlier: Frontier = {
      updatedAt: "2026-12-25T00:00:00.000Z",
      missed: [],
      papers: [
        paper({ id: "kept", topics: ["two"], title: "Kept" }),
        paper({ id: "stale", topics: ["two"], publishedOn: "2026-11-01", title: "Too old now" }),
        paper({ id: "gone", topics: ["one"], title: "No longer found" }),
      ],
    };
    const list = await gather(
      {
        now: () => NOW,
        topics,
        search: async (_q, _s, topic) => {
          if (topic.id === "two") throw new Error("down");
          return found([item()]);
        },
      },
      earlier,
    );
    expect(list!.missed).toEqual(["two"]);
    expect(list!.papers.map((p) => p.id).sort()).toEqual(["arxiv:2612.01234", "kept"]);
  });

  it("is nothing new when no topic could be asked: the caller keeps what it has", async () => {
    const list = await gather(
      { now: () => NOW, topics, search: async () => found([], ["arxiv: 503"]) },
      null,
    );
    expect(list).toBeNull();
  });
});

describe("the server's own list", () => {
  const first: Frontier = { updatedAt: "2026-12-20T00:00:00.000Z", papers: [], missed: [] };

  it("answers at once with what the release was built with, then with what it fetched", async () => {
    let now = NOW.getTime();
    let searches = 0;
    const frontier = createFrontier({
      now: () => new Date(now),
      topics,
      seed: () => first,
      live: true,
      search: async () => {
        searches += 1;
        return found([item()]);
      },
    });
    expect(frontier.current()).toBe(first);
    await frontier.settled();
    expect(frontier.current().papers).toHaveLength(1);
    expect(searches).toBe(2);
    // Not again while the list is fresh; again when it is six hours old.
    now += REFRESH_MS - 1000;
    frontier.current();
    await frontier.settled();
    expect(searches).toBe(2);
    now += 2000;
    frontier.current();
    await frontier.settled();
    expect(searches).toBe(4);
  });

  it("keeps its list when the sources fail and asks again in half an hour, not at once", async () => {
    let now = NOW.getTime();
    let searches = 0;
    const frontier = createFrontier({
      now: () => new Date(now),
      topics,
      seed: () => first,
      live: true,
      search: async () => {
        searches += 1;
        throw new Error("down");
      },
    });
    frontier.current();
    await frontier.settled();
    expect(frontier.current()).toBe(first);
    await frontier.settled();
    expect(searches).toBe(2);
    now += RETRY_MS + 1000;
    frontier.current();
    await frontier.settled();
    expect(searches).toBe(4);
  });

  it("asks nobody on a development server, under test, or when switched off", async () => {
    expect(frontierLive({ NODE_ENV: "production" })).toBe(true);
    expect(frontierLive({ NODE_ENV: "development" })).toBe(false);
    expect(frontierLive({ NODE_ENV: "production", CI: "true" })).toBe(false);
    expect(frontierLive({ NODE_ENV: "production", TLONIX_FRONTIER: "off" })).toBe(false);
    let searches = 0;
    const frontier = createFrontier({
      now: () => NOW,
      topics,
      seed: () => first,
      live: false,
      search: async () => {
        searches += 1;
        return found([]);
      },
    });
    frontier.current();
    await frontier.settled();
    expect(searches).toBe(0);
  });
});

describe("GET /api/frontier", () => {
  it("is the list, says whether this server fetches, and may be kept five minutes", async () => {
    const list: Frontier = { updatedAt: NOW.toISOString(), papers: [], missed: [] };
    const res = handleFrontier({ current: () => list, live: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await res.json()).toEqual({ ...list, live: true });
  });
});

describe("site/data/frontier.json, the list a release is built with", () => {
  const built = seed as Frontier;
  const known = new Set(FRONTIER_TOPICS.map((t) => t.id));

  it("holds real records: dated, linked, placed, under topics that exist, newest first", () => {
    expect(built.papers.length).toBeGreaterThan(20);
    expect(built.papers.length).toBeLessThanOrEqual(MAX_PAPERS);
    for (const p of built.papers) {
      expect(p.publishedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(p.url).toMatch(/^https:\/\//);
      expect(p.title.length).toBeGreaterThan(3);
      expect(p.where.length).toBeGreaterThan(1);
      expect(p.topics.length).toBeGreaterThan(0);
      for (const t of p.topics) expect(known.has(t)).toBe(true);
    }
    const days = built.papers.map((p) => p.publishedOn);
    expect([...days].sort().reverse()).toEqual(days);
    expect(new Set(built.papers.map((p) => p.id)).size).toBe(built.papers.length);
  });
});

describe("site/js/frontier.js, the page's own names for the topics", () => {
  it("names every topic the server gathers, and no other", () => {
    const script = readFileSync(new URL("../../site/js/frontier.js", import.meta.url), "utf8");
    const named = [...script.matchAll(/^\s*\["([a-z-]+)", t\("/gm)].map((m) => m[1]);
    expect([...named].sort()).toEqual(FRONTIER_TOPICS.map((t) => t.id).sort());
  });
});

describe("a paper's own words, for the guide", () => {
  const paper: FrontierPaper = {
    id: "arxiv:2612.01234",
    title: "Lattice signatures at home",
    url: "https://arxiv.org/abs/2612.01234",
    authors: ["Ada One"],
    moreAuthors: 0,
    where: "arXiv",
    publishedOn: "2026-12-20",
    preprint: true,
    topics: ["post-quantum"],
    excerpt: "We sign…",
    abstract: "We sign with lattices, at home.",
  };
  const HTML = `<html><head><style>p{}</style></head><body><nav>Skip</nav><article class="ltx_document">
<h1 class="ltx_title">Lattice signatures at home</h1>
<section><h2>1 Introduction</h2><p>Signing takes <math alttext="2\\,\\mathrm{ms}" display="inline"><mn>2</mn><annotation>x</annotation></math> &amp; no more.</p>
<p>${"A sentence of the paper. ".repeat(120)}</p><script>track()</script></section>
<section class="ltx_bibliography" id="bib"><h2>References</h2><p>[1] Somebody, something.</p></section>
</article><footer>arXiv</footer></body></html>`;

  it("builds arXiv's address from an id of the list, and from nothing else", () => {
    expect(arxivHtmlUrl("arxiv:2612.01234")).toBe("https://arxiv.org/html/2612.01234");
    expect(arxivHtmlUrl("arxiv:2612.01234v2")).toBe("https://arxiv.org/html/2612.01234");
    expect(arxivHtmlUrl("doi:10.1000/x")).toBeNull();
    expect(arxivHtmlUrl("arxiv:2612.01234/../../x")).toBeNull();
    expect(arxivHtmlUrl("https://evil.example/")).toBeNull();
  });

  it("reads the article as text: formulas as written, no scripts, no reference list", () => {
    const text = paperPlainText(HTML);
    expect(text).toContain(
      "Lattice signatures at home\n1 Introduction\nSigning takes 2\\,\\mathrm{ms} & no more.",
    );
    for (const gone of ["track()", "Somebody", "References", "Skip", "<"])
      expect(text).not.toContain(gone);
    expect(text.endsWith("arXiv")).toBe(false);
  });

  it("keeps the beginning and the end of a very long paper", () => {
    const long = `START ${"x".repeat(PAPER_CHARS * 2)} END`;
    const cut = fitPaper(long);
    expect(cut.length).toBeLessThan(PAPER_CHARS + 100);
    expect(cut.startsWith("START")).toBe(true);
    expect(cut.endsWith("END")).toBe(true);
    expect(cut).toContain("the middle of the paper is left out");
  });

  it("gives the paper itself, asks arXiv once, and falls back to the abstract", async () => {
    const asked: string[] = [];
    let now = 0;
    const reader = createPaperReader({
      now: () => now,
      waitMs: 1_000,
      get: async (url) => {
        asked.push(url);
        return url.endsWith("2612.01234") ? HTML : null;
      },
    });
    const first = await reader.read(paper);
    expect(first.full).toBe(true);
    expect(first.text).toContain("Signing takes");
    await reader.read(paper);
    expect(asked).toEqual(["https://arxiv.org/html/2612.01234"]);

    const other = { ...paper, id: "arxiv:2612.09999" };
    expect(await reader.read(other)).toEqual({ paper: other, text: paper.abstract, full: false });
    now += 30 * 60 * 1000;
    await reader.read(other); // a miss is remembered for an hour
    expect(asked).toHaveLength(2);

    const journal = { ...paper, id: "doi:10.1000/x", abstract: undefined };
    expect(await reader.read(journal)).toEqual({ paper: journal, text: "We sign…", full: false });
    expect(asked).toHaveLength(2);
  });

  it("does not hold an answer up for a slow arXiv, and has the paper the next time", async () => {
    let release: (html: string) => void = () => {};
    const reader = createPaperReader({
      now: () => 0,
      waitMs: 5,
      get: () => new Promise<string>((resolve) => (release = resolve)),
    });
    expect((await reader.read(paper)).full).toBe(false);
    release(HTML);
    await reader.settled();
    expect((await reader.read(paper)).full).toBe(true);
  });

  it("keeps a paper's whole abstract in the list", () => {
    const kept = toPaper(
      item({ abstract: `  We study\n prompt injection. ${"More. ".repeat(900)}` }),
      "agent-security",
      NOW,
    );
    expect(kept?.abstract?.startsWith("We study prompt injection. More.")).toBe(true);
    expect(kept?.abstract?.length).toBe(3_000);
    expect(toPaper(item({ abstract: "" }), "agent-security", NOW)?.abstract).toBeUndefined();
  });
});
