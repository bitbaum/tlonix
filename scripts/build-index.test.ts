import { describe, expect, it } from "vitest";
import { buildIndex, docChunks, pageChunks } from "./build-index.mjs";

const PAGE = `<!doctype html><html><head><title>Technology · Tlonix</title>
<style>.x{color:red}</style></head><body>
<nav><a href="index.html">Home</a><a href="manual.html">Manual navigation link</a></nav>
<main>
  <h1>How it <em>works</em></h1>
  <p>Tlonix keeps every version of the system, so nothing is lost when something changes for the worse.</p>
  <section id="rollback">
    <h2><span>3</span><span>Rolling back</span></h2>
    <p>Every update keeps the version before it. A broken update is undone at the next start.</p>
    <table><tr><td data-k="Status">works today, by hand</td><td data-k="Next">one click</td></tr></table>
    <script>secret()</script>
    <button>Try the demo button</button>
  </section>
  <section id="guide">
    <h2>The guide</h2>
    <p hidden>This paragraph is hidden from every reader and must not be quoted.</p>
    <p>The guide explains an update before it happens. Status: planned.</p>
  </section>
</main>
<footer>Footer text outside main is not part of any passage at all.</footer>
</body></html>`;

describe("pageChunks", () => {
  const chunks = pageChunks(PAGE, "technology.html");

  it("cuts a page at its sections, each knowing its page, anchor and heading", () => {
    expect(chunks.map((c) => [c.page, c.anchor, c.heading])).toEqual([
      ["technology.html", null, "How it works"],
      ["technology.html", "rollback", "3 Rolling back"],
      ["technology.html", "guide", "The guide"],
    ]);
    expect(chunks.every((c) => c.title === "Technology")).toBe(true);
  });

  it("keeps the words a reader sees, with what is planned and what works", () => {
    expect(chunks[1]?.text).toContain("A broken update is undone at the next start.");
    expect(chunks[1]?.text).toContain("Status: works today, by hand");
    expect(chunks[2]?.text).toContain("Status: planned.");
  });

  it("leaves out scripts, styles, navigation, controls and what is hidden", () => {
    const all = chunks.map((c) => c.text).join("\n");
    expect(all).not.toMatch(
      /secret\(\)|color:red|navigation link|demo button|hidden from every reader|Footer text/,
    );
  });

  it("cuts a long section into passages of a readable size that keep its anchor", () => {
    const long = `<html><head><title>Manual · Tlonix</title></head><body><main><section id="long"><h2>Long</h2>${Array.from(
      { length: 30 },
      (_, i) =>
        `<p>Paragraph ${i} says something about the system that takes a full line of words to say.</p>`,
    ).join("")}</section></main></body></html>`;
    const parts = pageChunks(long, "manual.html");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((c) => c.anchor === "long" && c.text.length <= 1100)).toBe(true);
  });
});

describe("docChunks", () => {
  it("cuts a document at its headings and links to no page", () => {
    const chunks = docChunks(
      "# Privacy\n\nWhat is stored about you, and why, in plain words for everybody.\n\n## Deleting\n\nEvery mail carries a link that removes your address for good.\n",
      "docs/privacy.md",
    );
    expect(chunks.map((c) => [c.page, c.doc, c.heading])).toEqual([
      [null, "docs/privacy.md", "Privacy"],
      [null, "docs/privacy.md", "Deleting"],
    ]);
  });
});

describe("buildIndex", () => {
  it("reads the real site and numbers its passages", () => {
    const index = buildIndex();
    expect(index.pages).toBeGreaterThanOrEqual(9);
    expect(index.chunks.length).toBeGreaterThan(50);
    expect(index.chunks.map((c) => c.id)).toEqual(index.chunks.map((_, i) => i));
    expect(index.chunks.every((c) => c.text.length >= 40 && c.title.length > 0)).toBe(true);
  });
});
