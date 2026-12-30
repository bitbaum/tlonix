import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ScienceItem } from "@bitbaum/sciencekit";
import {
  SHELVES,
  candidateLine,
  isHeld,
  isoWeek,
  issueBody,
  issueTitle,
  libraryHoldings,
  shelfLists,
} from "./library-watch.mjs";

const html = readFileSync(new URL("../site/library.html", import.meta.url), "utf8");
const held = libraryHoldings(html);

const paper = (over: Partial<ScienceItem>): ScienceItem => ({
  id: "openalex:W1",
  source: "openalex",
  kind: "paper",
  title: "A new paper",
  abstract: "",
  authors: [],
  venue: null,
  year: 2026,
  publishedOn: "2026-12-17",
  url: "https://doi.org/10.1/new",
  doi: "10.1/new",
  pdfUrl: null,
  citations: 0,
  institutions: [],
  funder: null,
  programme: null,
  amount: null,
  currency: null,
  ...over,
});

describe("the Library's holdings, read from site/library.html", () => {
  it("knows every entry, by arXiv id, DOI and title", () => {
    expect(held.entries).toBeGreaterThanOrEqual(120);
    expect(held.arxiv.has("1706.03762")).toBe(true); // Attention Is All You Need
    expect(held.doi.size).toBeGreaterThan(10);
  });

  it("skips a held work however it arrives", () => {
    const viaArxiv = paper({
      id: "arxiv:1706.03762",
      source: "arxiv",
      doi: null,
      url: "https://arxiv.org/abs/1706.03762",
    });
    const viaOpenAlex = paper({
      doi: "10.48550/arXiv.1706.03762",
      url: "https://doi.org/10.48550/arXiv.1706.03762",
      title: "Other title",
    });
    const viaTitle = paper({ title: "Computing Machinery and Intelligence", doi: "10.9/x" });
    expect(isHeld(viaArxiv, held)).toBe(true);
    expect(isHeld(viaOpenAlex, held)).toBe(true);
    expect(isHeld(viaTitle, held)).toBe(true);
    expect(isHeld(paper({}), held)).toBe(false);
  });
});

describe("the weekly issue", () => {
  it("is named by ISO week", () => {
    expect(isoWeek(new Date("2026-12-21T06:00:00Z"))).toEqual({ week: 52, year: 2026 });
    expect(isoWeek(new Date("2027-01-01T06:00:00Z"))).toEqual({ week: 53, year: 2026 });
    expect(issueTitle(new Date("2026-12-14T06:00:00Z"))).toBe(
      "Library: new papers, week 51 of 2026",
    );
  });

  it("lists title, authors, venue or arXiv id, date, link, citations and an excerpt", () => {
    const line = candidateLine(
      paper({
        id: "arxiv:2612.01234",
        source: "arxiv",
        kind: "preprint",
        title: "Agents [that] improve",
        authors: ["A", "B", "C", "D"],
        venue: "arXiv",
        url: "https://arxiv.org/abs/2612.01234",
        doi: null,
        citations: null,
        abstract: "We show something. ".repeat(30),
      }),
    );
    expect(line).toContain("**[Agents \\[that\\] improve](https://arxiv.org/abs/2612.01234)**");
    expect(line).toContain("A, B, C et al.");
    expect(line).toContain("arXiv:2612.01234");
    expect(line).toContain("2026-12-17");
    expect(line).toContain("citations not counted");
    expect(line).toMatch(/\n {2}> We show something\..*…$/);
  });

  it("keeps newest and most cited apart, without held or repeated works", () => {
    const fresh = paper({ title: "Fresh" });
    const heldOne = paper({
      title: "Held",
      id: "arxiv:1706.03762",
      url: "https://arxiv.org/abs/1706.03762",
    });
    const cited = paper({
      title: "Cited",
      citations: 90,
      doi: "10.1/c",
      url: "https://doi.org/10.1/c",
    });
    const lists = shelfLists([fresh, heldOne], [heldOne, fresh, cited], held, SHELVES[5]!.query);
    expect(lists.fresh.map((p: ScienceItem) => p.title)).toEqual(["Fresh"]);
    expect(lists.top.map((p: ScienceItem) => p.title)).toEqual(["Cited"]);
    expect(lists.skipped).toBe(2);
    const body = issueBody({
      now: new Date("2026-12-21T06:00:00Z"),
      held,
      failed: ["Models and agents: arxiv (export.arxiv.org 503)"],
      results: [{ shelf: SHELVES[5]!, ...lists }],
    });
    expect(body).toContain("## Models and agents (shelf G)");
    expect(body).toContain("since 2026-12-14");
    expect(body).toContain(
      "Not reached this week: Models and agents: arxiv (export.arxiv.org 503).",
    );
    expect(body.indexOf("**Newest**")).toBeLessThan(body.indexOf("**Most cited**"));
  });

  it("stays within what GitHub takes: excerpts go first, then entries, and it says so", () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        paper({ title: `Paper ${i}`, abstract: "word ".repeat(80) }),
      );
    const report = {
      now: new Date("2026-12-28T06:00:00Z"),
      held,
      failed: [],
      results: SHELVES.map((shelf) => ({ shelf, fresh: many(8), top: many(5), skipped: 0 })),
    };
    const whole = issueBody(report, Infinity);
    expect(whole).not.toContain("Shortened");
    const noExcerpts = issueBody(report, whole.length / 2);
    expect(noExcerpts.length).toBeLessThanOrEqual(whole.length / 2);
    expect(noExcerpts).toContain("Shortened to fit GitHub");
    expect(noExcerpts).toContain("Paper 7");
    const fewer = issueBody(report, whole.length / 5);
    expect(fewer.length).toBeLessThanOrEqual(whole.length / 5);
    expect(fewer).toContain("Paper 0");
    expect(issueBody(report).length).toBeLessThanOrEqual(65_000);
  });

  it("ranks a title match first and an unmoderated deposit after a journal", () => {
    const q = { phrases: ["tool use"], context: ["agents"] };
    const inAbstract = paper({
      title: "At work",
      abstract: "On tool use.",
      publishedOn: "2026-12-18",
    });
    const inTitle = paper({ title: "Tool use by agents", publishedOn: "2026-12-16" });
    const deposit = paper({
      title: "Tool use by agents, again",
      venue: "Zenodo (CERN European Organization for Nuclear Research)",
    });
    const { fresh } = shelfLists([inAbstract, deposit, inTitle], [], held, q);
    expect(fresh.map((p: ScienceItem) => p.title)).toEqual([
      "Tool use by agents",
      "Tool use by agents, again",
      "At work",
    ]);
  });

  it("searches every shelf named for the watch", () => {
    expect(SHELVES).toHaveLength(14);
    expect(new Set(SHELVES.map((s) => s.id)).size).toBe(SHELVES.length);
    for (const s of SHELVES) expect(s.query.phrases.length).toBeGreaterThan(2);
  });
});
