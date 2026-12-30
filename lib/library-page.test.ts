import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The Library is one hand-edited page: these are the facts it states about
// itself, which a moved or added work would otherwise leave wrong.
const html = readFileSync(join(process.cwd(), "site", "library.html"), "utf8");
const shelves = [
  ...html.matchAll(
    /<section class="lib-shelf"[^>]*data-shelf="(\w)" data-room="(\w+)"[\s\S]*?<\/section>/g,
  ),
].map(([body, shelf, room]) => ({
  body,
  shelf,
  room,
  works: [
    ...body.matchAll(
      /<article class="lib-entry" id="(\w+)"[^>]*data-home="(\w)"[^>]*data-shelves="([^"]*)"/g,
    ),
  ],
}));
const ids = new Set(shelves.flatMap((s) => s.works.map((w) => w[1])));

describe("the Library page", () => {
  it("files every work once, on the shelf it names as its home", () => {
    const all = shelves.flatMap((s) => s.works.map((w) => w[1]));
    expect(all.length).toBe(ids.size);
    expect(all.length).toBe(html.match(/<article class="lib-entry"/g)?.length);
    for (const s of shelves)
      for (const [, id, home, on] of s.works) {
        expect(home, id).toBe(s.shelf);
        expect(on!.split(" "), id).toContain(s.shelf);
      }
  });

  it("says of every work why it matters, to any reader", () => {
    expect(
      html.match(/<p class="lib-why"><span class="lib-k">Why it matters<\/span>/g)?.length,
    ).toBe(ids.size);
    expect(html).not.toMatch(/<span class="lib-k">For (us|Tlonix)<\/span>/);
  });

  it("counts its works and shelves rightly", () => {
    for (const s of shelves)
      expect(s.body, `shelf ${s.shelf}`).toContain(
        `<span class="t">${s.works.length} works</span>`,
      );
    expect(html).toContain(`<p class="lede">${ids.size} works on `);
  });

  it("opens a room for every shelf, and only onto rooms that exist", () => {
    const doors = [...html.matchAll(/data-lib-door="(\w+)"/g)].map((m) => m[1]);
    expect(new Set(shelves.map((s) => s.room))).toEqual(new Set(doors));
    for (const d of doors) expect(html).toContain(`id="room-${d}"`);
  });

  it("keeps the filter small: rooms hold the shelves and the search finds the authors", () => {
    expect(html).not.toMatch(/data-f="(shelf|author):/);
    expect(html.match(/data-f="/g)!.length).toBeLessThan(32);
  });

  it("follows each question through works that are here", () => {
    const paths = [...html.matchAll(/data-lib-path="\w+" data-ids="([^"]+)"/g)].map((m) =>
      m[1]!.split(" "),
    );
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      expect(path).toHaveLength(5); // the button says five
      for (const id of path) expect(ids.has(id), id).toBe(true);
    }
  });
});

// Both pages stand on the same bar and the same styles. When the Library was
// rebuilt, styles only the Frontier still used went with it, and the Frontier
// was left without a filter: a page may not use a class nobody styles.
describe("the bar the Library and the Frontier share", () => {
  const css = readFileSync(join(process.cwd(), "site", "style.css"), "utf8");
  // names a script or a reader of the page looks for, with no look of their own
  const NAMES = new Set(["lib-kw", "lib-level", "lib-read", "lib-why", "fr-results"]);

  for (const name of ["library", "frontier"]) {
    const page = readFileSync(join(process.cwd(), "site", `${name}.html`), "utf8");

    it(`styles every class of its own that ${name}.html uses`, () => {
      const used = new Set(
        [...page.matchAll(/class="([^"]*)"/g)]
          .flatMap((m) => m[1]!.split(/\s+/))
          .filter((c) => /^(lib|fr)-/.test(c) && !NAMES.has(c)),
      );
      const bare = [...used].filter((c) => !new RegExp(`\\.${c}(?![\\w-])`).test(css));
      expect(bare).toEqual([]);
    });

    it(`gives ${name}.html the search, the button and the sheet inside one bar`, () => {
      const bar = page.match(/<div class="lib-bar"[\s\S]*?<\/aside>/)?.[0] ?? "";
      for (const part of ["lib-search", "lib-open", "lib-rail", "lib-panel", "lib-show"])
        expect(bar).toContain(`class="${part}"`);
      expect(page).toContain('src="js/lib-bar.js"');
    });
  }
});
