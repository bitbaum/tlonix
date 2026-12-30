import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { credits } from "./music-from-klangy.mjs";

const SITE = join(import.meta.dirname, "..", "site");
const music = JSON.parse(readFileSync(join(SITE, "data/music.json"), "utf8"));
const ids: string[] = music.tracks.map((t: { id: string }) => t.id).sort();

describe("the recordings on the site", () => {
  it("are all in the catalogue, and all in the catalogue are there", () => {
    const files = readdirSync(join(SITE, "audio")).filter((f) => f.endsWith(".mp3"));
    expect(files.map((f) => f.slice(0, -4)).sort()).toEqual(ids);
  });

  it("say whom to thank: the credits are what the catalogue says", () => {
    expect(readFileSync(join(SITE, "audio/CREDITS.txt"), "utf8")).toBe(credits(music));
  });
});
