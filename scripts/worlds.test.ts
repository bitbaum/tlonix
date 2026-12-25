import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "../lib/security";

const read = (path: string) => readFileSync(path, "utf8");
const codes = (JSON.parse(read("site/i18n/locales.json")) as { code: string }[]).map((l) => l.code);

describe("the page of Worlds", () => {
  it.each(codes)("has a picture, a name and a line for every World (%s)", (code) => {
    const root = code === "en" ? "" : `${code}/`;
    const page = read(`site/${root}worlds.html`);
    const names = new Function(
      "t",
      `${read("site/js/common.js").match(/const WORLD_NAMES = \{[\s\S]*?\};/)![0]} return WORLD_NAMES;`,
    )((s: string) => s) as Record<string, string>;
    const cards = [
      ...page.matchAll(
        /<a class="wcard" href="([^"]+)" data-world="(\w+)"><img src="([^"]+)".*?<b class="wname">([^<]+)<\/b><span class="wd">([^<]+)</g,
      ),
    ];
    expect(cards.map((c) => c[2]).sort()).toEqual(Object.keys(names).sort());
    for (const [, href, id, image] of cards) {
      expect(href).toBe(`${root}worlds.html#w-${id}`);
      expect(existsSync(`site/${image}`)).toBe(true);
    }
  });
});

describe("Use my location", () => {
  it("may ask the browser: the site does not forbid it to itself", () => {
    expect(JSON.stringify(SECURITY_HEADERS)).toContain("geolocation=(self)");
  });
});
