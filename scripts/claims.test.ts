import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkClaims, plain, roadmapOf } from "./lib/claims.mjs";

// The site once said the licence was undecided, the installer planned and the
// Worlds eight, long after none of it was true. The facts now live in one
// list, site/data/claims.json, and this fails when a page says otherwise.
const ROOT = join(import.meta.dirname, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const claims = JSON.parse(read("site/data/claims.json"));

// The English pages: the other languages are built from them (check:i18n).
// library.html is left out: it names other people's works and their versions.
const pages = Object.fromEntries(
  readdirSync(join(ROOT, "site"))
    .filter((file) => file.endsWith(".html") && file !== "library.html")
    .map((file) => [file, read(`site/${file}`)]),
);
const real = () => ({
  claims,
  pages,
  packageLicence: JSON.parse(read("package.json")).license as string,
  licenceText: read("LICENSE"),
  worldsShipped: Object.keys(JSON.parse(read("distro/worlds/registry.json")).worlds).length,
  locales: (JSON.parse(read("site/i18n/locales.json")) as unknown[]).length,
  imageVersion: /^\s*version = "([^"]+)";/m.exec(read("distro/iso/live.nix"))?.[1] ?? "",
});

describe("the site says what the list of facts says", () => {
  it("on every page, in package.json, LICENSE, the Worlds, the languages and the image", () => {
    expect(checkClaims(real())).toEqual([]);
  });

  it("has every exception written out with its reason", () => {
    for (const reason of Object.values(claims.exceptions))
      expect(String(reason).length).toBeGreaterThan(20);
  });
});

// A made-up site, so that we know the check fails when it should.
const road = (lines: string) =>
  `<section id="roadmap"><ul class="statlist">${lines}</ul></section>`;
const small = {
  licence: "MIT",
  versions: { module: "0.1", image: "0.3.0-preview" },
  worlds: 12,
  languages: 9,
  roadmap: {
    "rm-backup": { state: "planned", text: "Backup over the network" },
    "rm-picker": { state: "today", text: "The World picker" },
  },
  exceptions: {} as Record<string, string>,
};
const mission = road(
  '<li id="rm-backup"><span>Backup over the network</span><span class="st st-plan">planned</span></li>' +
    '<li id="rm-picker"><span>The World picker</span><span class="st st-today">works today</span></li>',
);
const made = (page: string, over: Partial<Parameters<typeof checkClaims>[0]> = {}) =>
  checkClaims({
    claims: small,
    pages: { "mission.html": mission, "page.html": page },
    packageLicence: "MIT",
    licenceText: "MIT License\n\nCopyright",
    worldsShipped: 12,
    locales: 9,
    imageVersion: "0.3.0-preview",
    ...over,
  });

describe("the check itself", () => {
  it("passes a page that says what the list says", () => {
    expect(
      made(
        '<p>Twelve painted Worlds, under the MIT licence. Install Tlonix 0.1. The site is in nine languages. Backup: <a class="st st-plan" href="mission.html#rm-backup">planned</a></p>',
      ),
    ).toEqual([]);
  });

  it("fails when a page says the licence is not chosen", () => {
    expect(made("<p>The system will be open source; its licence is not chosen yet.</p>")).toEqual([
      "page.html: says the licence is not decided; it is MIT",
    ]);
  });

  it("fails when a page counts the Worlds, the languages or the version differently", () => {
    expect(made("<p>Eight painted Worlds ship today.</p>")).toEqual([
      'page.html: says "Eight painted Worlds"; there are 12 Worlds',
    ]);
    expect(made("<p>The site is in five languages.</p>")).toEqual([
      'page.html: says "site is in five languages"; there are 9',
    ]);
    expect(made("<p>Install Tlonix 0.2 now.</p>")[0]).toContain('says "Tlonix 0.2"');
  });

  it("fails when a planned label has no link to the roadmap, or a link to nothing", () => {
    expect(made('<p>Snapshots <span class="st st-plan">planned</span></p>')[0]).toContain(
      'a "planned" label has no link to a roadmap item',
    );
    expect(
      made('<p>Snapshots <a class="st st-plan" href="mission.html#rm-nothing">planned</a></p>'),
    ).toEqual(["page.html: a label points at rm-nothing, which is not on the roadmap"]);
  });

  it("lets a label without a link pass only for a reason the list has", () => {
    const page = '<p>Loki <span class="st st-idea" data-why="other-product">idea</span></p>';
    expect(made(page)[0]).toContain(
      'gives the reason "other-product", which the list does not have',
    );
    expect(
      checkClaims({
        ...real(),
        claims: { ...small, exceptions: { "other-product": "Another product's state." } },
        pages: { "mission.html": mission, "page.html": page },
      }),
    ).toEqual([]);
  });

  it("fails when a page calls working what the roadmap plans, and the reverse", () => {
    expect(
      made('<p>Backup <a class="st st-today" href="mission.html#rm-backup">works today</a></p>'),
    ).toEqual([
      'page.html: a "today" label points at rm-backup, which the roadmap calls "planned"',
    ]);
    expect(
      made('<p>Picker <a class="st st-plan" href="mission.html#rm-picker">planned</a></p>'),
    ).toEqual(['page.html: a "plan" label points at rm-picker, which the roadmap calls "today"']);
  });

  it("fails when the roadmap and the list disagree, or a roadmap line has no id", () => {
    const moved = mission.replace(
      '<span class="st st-plan">planned</span>',
      '<span class="st st-today">works today</span>',
    );
    expect(checkClaims({ ...real(), claims: small, pages: { "mission.html": moved } })).toEqual([
      'mission.html: rm-backup is "today" on the page and "planned" in the list',
    ]);
    const more = mission.replace(
      "</ul>",
      '<li><span>Something new</span><span class="st st-plan">planned</span></li></ul>',
    );
    expect(checkClaims({ ...real(), claims: small, pages: { "mission.html": more } })[0]).toContain(
      "1 roadmap line(s) without an id",
    );
  });

  it("fails when package.json, LICENSE, the Worlds, the languages or the image say otherwise", () => {
    expect(made("", { packageLicence: "UNLICENSED" })).toEqual([
      "package.json says the licence is UNLICENSED; the list says MIT",
    ]);
    expect(made("", { licenceText: "GNU GENERAL PUBLIC LICENSE" })).toEqual([
      'LICENSE does not begin with "MIT License"',
    ]);
    expect(made("", { worldsShipped: 13 })).toEqual([
      "distro/worlds has 13 Worlds; the list says 12",
    ]);
    expect(made("", { locales: 10 })).toEqual(["the site is in 10 languages; the list says 9"]);
    expect(made("", { imageVersion: "0.4.0" })).toEqual([
      "the image is version 0.4.0; the list says 0.3.0-preview",
    ]);
  });

  it("reads a roadmap and takes the tags out of a text", () => {
    expect(roadmapOf(mission).items["rm-picker"]).toEqual({
      state: "today",
      text: "The World picker",
    });
    expect(plain("<p>a <b>b</b>\n c</p>")).toBe("a b c");
  });

  it("fails for a measured figure the list of numbers does not have", () => {
    const page = "<p>Held still, the sky cost 0.7% of one core, and the model got 9 right.</p>";
    expect(made(page)).toEqual([
      'page.html: says "0.7% of one core", a measured figure the list of numbers does not have',
      'page.html: says "got 9 right", a measured figure the list of numbers does not have',
    ]);
    const known = {
      ...small,
      numbers: [
        { say: "0.7% of one core", where: "the desktop test, two runs", date: "2026-12-19" },
      ],
    };
    expect(made("<p>It cost 0.7% of one core in our test.</p>", { claims: known })).toEqual([]);
    // A size or a requirement is not a measurement of ours.
    expect(made("<p>The image is 4.8 GB and wants 16 GB of memory.</p>")).toEqual([]);
  });

  it("fails for a number without its place or its day, and for one no page says", () => {
    const loose = {
      ...small,
      numbers: [{ say: "0.7% of one core", where: "", date: "last week" }],
    };
    expect(made("<p>Nothing measured here.</p>", { claims: loose })).toEqual([
      'the number "0.7% of one core" does not say where it was measured',
      'the number "0.7% of one core" has no date',
      'the list has the number "0.7% of one core", which no page says',
    ]);
  });

  it("fails when the labels on the pages are not the labels in the list", () => {
    const two = { ...small, labels: { plan: "planned", today: "works today" } };
    expect(made("<p>Every feature carries one of two labels.</p>", { claims: two })).toEqual([]);
    expect(made("<p>Every feature carries one of four labels.</p>", { claims: two })).toEqual([
      'page.html: says "one of four labels"; the site uses 2 labels',
    ]);
    expect(made('<p>Soon <span class="st st-soon">soon</span></p>', { claims: two })).toEqual([
      'a page uses the label "soon", which the list of labels does not have',
    ]);
    const three = { ...small, labels: { ...two.labels, idea: "idea" } };
    expect(made("<p>Nothing.</p>", { claims: three })).toEqual([
      'the list has the label "idea", which no page uses',
    ]);
  });
});
