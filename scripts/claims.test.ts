import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runClaimsCheck } from "@bitbaum/bip-kit/node";
import { describe, expect, it } from "vitest";
import { checkOwn, plain, roadmapOf } from "./lib/claims.mjs";

// The site once said the licence was undecided, the installer planned and the
// Worlds eight, long after none of it was true. The facts now live in one
// list, site/data/claims.json. The shared check (`bip-claims check`, from
// @bitbaum/bip-kit) holds the facts, the labels' links and the measured
// figures; scripts/lib/claims.mjs holds what only this site has.
const ROOT = join(import.meta.dirname, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const claims = JSON.parse(read("site/data/claims.json"));

// The English pages: the other languages are built from them (check:i18n).
const pages = Object.fromEntries(
  readdirSync(join(ROOT, "site"))
    .filter((file) => file.endsWith(".html"))
    .map((file) => [file, read(`site/${file}`)]),
);
// The Library names other people's works and their versions.
const real = () => ({ claims, pages, versionFree: ["library.html"] });

describe("the site says what the list of facts says", () => {
  it("by the shared check: facts, labels with their roadmap items, measured figures", async () => {
    const run = await runClaimsCheck({ root: ROOT, claims: "site/data/claims.json" });
    expect(run.problem).toBeUndefined();
    expect(run.findings.map((f) => `${f.file ?? ""}:${f.line ?? ""} ${f.say}`)).toEqual([]);
    // It read the pages this test reads, and no other.
    expect(run.pages).toBe(Object.keys(pages).length);
  });

  it("and by what only this site has: the roadmap page, the versions, the labels", () => {
    expect(checkOwn(real())).toEqual([]);
  });

  // ROADMAP.md is the same roadmap once more, in the form Loki reads for its
  // public map of projects (bitbaum/loki, building-in-public-records.md). A
  // second copy drifts unless something holds it to the list: its items are
  // the list's, in the list's order, ticked when they work today and carrying
  // their state when they do not; its chapters are the mission page's.
  it("ROADMAP.md has the list's items, each with its state, under the page's chapters", () => {
    const file = read("ROADMAP.md");
    const written = [...file.matchAll(/^- \[([ x])\] (.+)$/gm)].map((m) =>
      m[1] === "x" ? `${m[2] ?? ""} (today)` : (m[2] ?? ""),
    );
    const listed = Object.values(
      claims.roadmap as Record<string, { state: string; text: string }>,
    ).map(({ state, text }) => `${text} (${state})`);
    expect(written).toEqual(listed);

    const chapters = [...file.matchAll(/^### (.+)$/gm)].map((m) => m[1] ?? "");
    const onThePage = [...(pages["mission.html"] ?? "").matchAll(/<h3>(.*?)<\/h3>/g)].map((m) =>
      plain(m[1]),
    );
    expect(chapters.length).toBeGreaterThan(0);
    for (const chapter of chapters) expect(onThePage).toContain(chapter);
  });

  it("is run by verify", () => {
    const scripts = JSON.parse(read("package.json")).scripts as Record<string, string>;
    expect(scripts["check:claims"]).toContain("bip-claims check --claims site/data/claims.json");
    expect(scripts.verify).toContain("pnpm run check:claims");
  });
});

// A made-up site, so that we know the check fails when it should.
const road = (lines: string) =>
  `<section id="roadmap"><ul class="statlist">${lines}</ul></section>`;
const small = {
  facts: { moduleVersion: { value: "0.1" }, imageVersion: { value: "0.3.0-preview" } },
  labels: { kinds: { plan: "planned", today: "works" } },
  roadmap: {
    "rm-backup": { state: "planned", text: "Backup over the network" },
    "rm-picker": { state: "today", text: "The World picker" },
    "rm-image": { state: "preview", text: "The installer image" },
  },
  exceptions: {} as Record<string, string>,
};
const mission = road(
  '<li id="rm-backup"><span>Backup over the network</span><span class="st st-plan">planned</span></li>' +
    '<li id="rm-picker"><span>The World picker</span><span class="st st-today">works today</span></li>' +
    '<li id="rm-image"><span>The installer image</span><span class="st st-dev">preview</span></li>',
);
const made = (page: string, over: Record<string, unknown> = {}) =>
  checkOwn({
    claims: { ...small, ...over },
    pages: { "mission.html": mission, "page.html": page },
  });

describe("what only this site checks", () => {
  it("passes a page that says what the list says", () => {
    expect(
      made(
        '<p>Install Tlonix 0.1, image version 0.3.0-preview. Backup: <a class="st st-plan" href="mission.html#rm-backup">planned</a></p>',
      ),
    ).toEqual([]);
  });

  it("fails when a page names a version that is neither the module's nor the image's", () => {
    expect(made("<p>Install Tlonix 0.2 now.</p>")[0]).toContain('says "Tlonix 0.2"');
    expect(
      checkOwn({
        claims: small,
        pages: { "mission.html": mission, "library.html": "<p>Version 9.9 of a book.</p>" },
        versionFree: ["library.html"],
      }),
    ).toEqual([]);
  });

  it("fails when a label does not wear exactly its item's state", () => {
    expect(
      made('<p>Backup <a class="st st-today" href="mission.html#rm-backup">works today</a></p>'),
    ).toEqual([
      'page.html: a "today" label points at rm-backup, which the roadmap calls "planned"',
    ]);
    expect(
      made('<p>Picker <a class="st st-plan" href="mission.html#rm-picker">planned</a></p>'),
    ).toEqual(['page.html: a "plan" label points at rm-picker, which the roadmap calls "today"']);
    // Neither has shipped, so the shared check lets this one through.
    expect(
      made('<p>Image <a class="st st-plan" href="mission.html#rm-image">planned</a></p>'),
    ).toEqual(['page.html: a "plan" label points at rm-image, which the roadmap calls "preview"']);
  });

  it("fails when the roadmap and the list disagree, or a roadmap line has no id", () => {
    const moved = mission.replace(
      '<span class="st st-plan">planned</span>',
      '<span class="st st-today">works today</span>',
    );
    expect(checkOwn({ claims: small, pages: { "mission.html": moved } })).toEqual([
      'mission.html: rm-backup is "today" on the page and "planned" in the list',
    ]);
    const reworded = mission.replace("Backup over the network", "Backup to the cloud");
    expect(checkOwn({ claims: small, pages: { "mission.html": reworded } })[0]).toContain(
      'rm-backup reads "Backup to the cloud" on the page',
    );
    const more = mission.replace(
      "</ul>",
      '<li><span>Something new</span><span class="st st-plan">planned</span></li></ul>',
    );
    expect(checkOwn({ claims: small, pages: { "mission.html": more } })[0]).toContain(
      "1 roadmap line(s) without an id",
    );
  });

  it("reads a roadmap and takes the tags out of a text", () => {
    expect(roadmapOf(mission).items["rm-picker"]).toEqual({
      state: "today",
      text: "The World picker",
    });
    expect(plain("<p>a <b>b</b>\n c</p>")).toBe("a b c");
  });

  it("fails when the sentence that counts the labels miscounts, or a label is never used", () => {
    const two = { labelNames: { plan: "planned", today: "works today" } };
    expect(made("<p>Every feature carries one of two labels.</p>", two)).toEqual([]);
    expect(made("<p>Every feature carries one of four labels.</p>", two)).toEqual([
      'page.html: says "one of four labels"; the site uses 2 labels',
    ]);
    const three = {
      labelNames: { ...two.labelNames, idea: "idea" },
      labels: { kinds: { ...small.labels.kinds, idea: "idea" } },
    };
    expect(made("<p>Nothing.</p>", three)).toEqual([
      'the list has the label "idea", which no page uses',
    ]);
    // The names and the kinds the shared check knows must be one list.
    expect(made("<p>Nothing.</p>", { labelNames: { ...two.labelNames, soon: "soon" } })).toContain(
      'the label "soon" is in one of the list\'s two tables of labels only',
    );
  });

  it("fails for an exception without its reason", () => {
    expect(made("<p>Nothing.</p>", { exceptions: { example: "because" } })).toEqual([
      'the exception "example" has no reason written out',
    ]);
  });
});
