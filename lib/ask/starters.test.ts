import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INDEX, passageHref, passagesFor, search } from "./retrieve";
import { DEFAULT_STARTERS, PAGE_STARTERS, pageKey } from "./starters";

describe("the questions the guide offers", () => {
  const pages = readdirSync(join(process.cwd(), "site")).filter((name) => name.endsWith(".html"));

  it("has some for every page of the site, and for no page that is gone", () => {
    expect(Object.keys(PAGE_STARTERS).sort()).toEqual(pages.sort());
  });

  it("offers three or four that differ; the Frontier's stand after its papers", () => {
    for (const [page, { starters }] of Object.entries(PAGE_STARTERS)) {
      expect(new Set(starters).size, page).toBe(starters.length);
      expect(starters.length, page).toBeGreaterThanOrEqual(page === "frontier.html" ? 1 : 3);
      expect(starters.length, page).toBeLessThanOrEqual(4);
    }
  });

  it("offers a page's questions only if that page is where the answer is found", () => {
    // These are answered from the whole site, not from the page they are asked on.
    const anywhere = new Set(["index.html", "log.html", "technology.html"]);
    const lost: string[] = [];
    for (const [page, { starters }] of Object.entries(PAGE_STARTERS)) {
      for (const question of starters) {
        const from = passagesFor(question, `/${page}`, search).map((hit) => hit.page);
        if (anywhere.has(page) ? from.length === 0 : !from.includes(page))
          lost.push(`${page}: ${question} (found on ${from.join(", ") || "no page"})`);
      }
    }
    expect(lost).toEqual([]);
  });

  it("finds the book a Library question is about", () => {
    const works = (question: string) =>
      search(question, 5)
        .filter((hit) => passageHref(hit)?.startsWith("/library.html#"))
        .map((hit) => `${hit.heading} ${hit.text}`)
        .join(" ");
    for (const [question, author] of [
      ["Girard", "Girard"],
      ["Bitcoin", "Nakamoto"],
      ["Popper", "Popper"],
      ["Hoppe", "Hoppe"],
    ] as const) {
      const asked = PAGE_STARTERS["library.html"]?.starters.find((s) => s.includes(question));
      expect(works(asked ?? ""), question).toContain(author);
    }
  });

  it("finds every work of the Library by its title, though the title is a button", () => {
    const works = INDEX.chunks.filter(
      (c) => c.page === "library.html" && /^[a-z]\d+$/.test(c.anchor ?? ""),
    );
    expect(works.length).toBeGreaterThan(400);
    expect(works.filter((c) => !c.heading.trim()).map((c) => c.anchor)).toEqual([]);
    expect(search("Bitcoin: A Peer-to-Peer Electronic Cash System")[0]?.anchor).toBe("d08");
  });

  it("knows the page in every language, with and without its ending", () => {
    expect(pageKey("/library.html")).toBe("library.html");
    expect(pageKey("/de/library.html?topic=money")).toBe("library.html");
    expect(pageKey("/library")).toBe("library.html");
    expect(pageKey("/pt-BR/")).toBe("index.html");
    expect(pageKey("/")).toBe("index.html");
    expect(pageKey(null)).toBe("");
    expect(DEFAULT_STARTERS.length).toBe(4);
  });
});
