import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_LABELS, checkClaims, roadmapFromRegister } from "@bitbaum/bip-kit";
import { runClaimsCheck } from "@bitbaum/bip-kit/node";
import { describe, expect, it } from "vitest";
import { checkOwn, plain, roadmapOf } from "./lib/claims.mjs";

// The site once said the licence was undecided, the installer planned and the
// Worlds eight, long after none of it was true. The facts now live in one
// list, site/data/claims.json. The shared check (`bip-claims check`, from
// @bitbaum/bip-kit) holds the facts, the measured figures, the labels with
// their links and their exact state, the two versions a page may name and the
// roadmap page item for item; scripts/lib/claims.mjs holds what only this site
// has.
const ROOT = join(import.meta.dirname, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const claims = JSON.parse(read("site/data/claims.json"));

// The English pages: the other languages are built from them (check:i18n).
const pages = Object.fromEntries(
  readdirSync(join(ROOT, "site"))
    .filter((file) => file.endsWith(".html"))
    .map((file) => [file, read(`site/${file}`)]),
);
const real = () => ({ claims, pages });

describe("the site says what the list of facts says", () => {
  it("by the shared check: facts, labels, versions, the roadmap page, measured figures", async () => {
    const run = await runClaimsCheck({ root: ROOT, claims: "site/data/claims.json" });
    expect(run.problem).toBeUndefined();
    expect(run.findings.map((f) => `${f.file ?? ""}:${f.line ?? ""} ${f.say}`)).toEqual([]);
    // It read the pages this test reads, and no other.
    expect(run.pages).toBe(Object.keys(pages).length);
  });

  it("and by what only this site has: a roadmap label's words, the count of labels", () => {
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

// The list's own patterns (where a label is, what a version looks like, which
// ids are roadmap items) are this site's, so here they are shown to bite: the
// real pages with one thing changed, through the shared check as verify runs
// it. A check that cannot fail checks nothing.
const shared = (change: (file: string, text: string) => string) =>
  checkClaims({
    register: claims,
    roadmap: roadmapFromRegister(claims.roadmap, (claims.labels ?? DEFAULT_LABELS).kinds),
    pages: Object.fromEntries(
      Object.entries(pages).map(([file, text]) => [`site/${file}`, change(file, text)]),
    ),
    exists: () => true,
  }).map((f) => `${f.file ?? ""}: ${f.say}`);
const on = (page: string, from: string, to: string) => (file: string, text: string) => {
  if (file !== page) return text;
  expect(text).toContain(from);
  return text.replace(from, to);
};

describe("the list's patterns bite on the real pages", () => {
  it("passes the pages as they are", () => {
    expect(shared((_, text) => text)).toEqual([]);
  });

  it("fails when a label does not wear exactly its item's state", () => {
    // Neither has shipped: before bip-kit 0.17.0 the shared check let this through.
    const item = claims.roadmap["rm-secrets-backup"];
    expect(item.state).toBe("planned");
    expect(
      shared(
        on(
          "manual.html",
          '<a class="st st-plan" href="mission.html#rm-secrets-backup">',
          '<a class="st st-idea" href="mission.html#rm-secrets-backup">',
        ),
      ),
    ).toEqual([
      `site/manual.html: a "idea" label says idea for "${item.text}", which the list has as planned`,
    ]);
  });

  it("fails when a page names a version that is neither the module's nor the image's", () => {
    // The list names the two once more, as the values a page may state: they are the same two.
    const { versions, moduleVersion, imageVersion } = claims.facts;
    expect(versions.values).toEqual([moduleVersion.value, imageVersion.value]);
    expect(shared(on("install.html", "</main>", "<p>Install Tlonix 0.2 now.</p></main>"))).toEqual([
      'site/install.html: says "Tlonix 0.2"; the list says versions is 0.1 or 0.3.0-preview',
    ]);
    // The Library names other people's works and their versions.
    expect(shared(on("library.html", "</main>", "<p>Version 9.9 of a book.</p></main>"))).toEqual(
      [],
    );
  });

  it("fails when the roadmap page and the list disagree", () => {
    const mission = (from: string, to: string) => shared(on("mission.html", from, to));
    const title = claims.roadmap["rm-world-picker"].text as string;
    expect(mission(`<span>${title}</span>`, "<span>The World chooser</span>")).toEqual([
      `site/mission.html: "rm-world-picker" reads "The World chooser"; the list has "${title}"`,
    ]);
    const renamed = mission('<li id="rm-world-picker">', '<li id="rm-world-chooser">');
    expect(renamed).toContain(
      'site/mission.html: has the roadmap item "rm-world-chooser", which the roadmap in the list does not have',
    );
    expect(renamed).toContain(
      `site/mission.html: the roadmap item "rm-world-picker" ("${title}") is not on the page: no element has that id`,
    );
    expect(mission('<li id="rm-world-picker">', "<li>")).toContain(
      "site/mission.html: a line of the roadmap has no id, so it cannot be in the list",
    );
  });
});

// A made-up site, so that we know our own check fails when it should.
const road = (lines: string) =>
  `<section id="roadmap"><ul class="statlist">${lines}</ul></section>`;
const small = {
  labels: { kinds: { plan: "planned", today: "works", dev: "preview" } },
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
    expect(made("<p>Nothing.</p>")).toEqual([]);
  });

  it("fails when a roadmap label's words say another state than the list has", () => {
    // The class still says "planned", so the shared check, which reads the class, passes it.
    const moved = mission.replace(
      '<span class="st st-plan">planned</span>',
      '<span class="st st-plan">works today</span>',
    );
    expect(checkOwn({ claims: small, pages: { "mission.html": moved } })).toEqual([
      'mission.html: rm-backup says "today" on the page and is "planned" in the list',
    ]);
    const developed = mission.replace(">preview</span>", ">in development</span>");
    expect(checkOwn({ claims: small, pages: { "mission.html": developed } })).toEqual([
      'mission.html: rm-image says "development" on the page and is "preview" in the list',
    ]);
  });

  it("fails when a roadmap line is in no form that can be read", () => {
    const more = mission.replace(
      "</ul>",
      '<li id="rm-new">Something new, <span class="st st-plan">planned</span></li></ul>',
    );
    expect(checkOwn({ claims: small, pages: { "mission.html": more } })).toEqual([
      "mission.html: 1 roadmap line(s) not in the usual form, so nothing reads them",
    ]);
    // A line in the usual form without an id is read here; that it has no id is the shared check's finding.
    const unnamed = mission.replace(
      "</ul>",
      '<li><span>Something new</span><span class="st st-plan">planned</span></li></ul>',
    );
    expect(checkOwn({ claims: small, pages: { "mission.html": unnamed } })).toEqual([]);
  });

  it("reads a roadmap and takes the tags out of a text", () => {
    expect(roadmapOf(mission).items["rm-picker"]).toEqual({
      state: "today",
      text: "The World picker",
    });
    expect(plain("<p>a <b>b</b>\n c</p>")).toBe("a b c");
  });

  it("fails when the sentence that counts the labels miscounts, or a label is never used", () => {
    const two = {
      labelNames: { plan: "planned", today: "works today", dev: "preview" },
    };
    expect(made("<p>Every feature carries one of three labels.</p>", two)).toEqual([]);
    expect(made("<p>Every feature carries one of four labels.</p>", two)).toEqual([
      'page.html: says "one of four labels"; the site uses 3 labels',
    ]);
    const more = {
      labelNames: { ...two.labelNames, idea: "idea" },
      labels: { kinds: { ...small.labels.kinds, idea: "idea" } },
    };
    expect(made("<p>Nothing.</p>", more)).toEqual([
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
