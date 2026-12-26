// The recordings on this site are Klangy's: it keeps the catalogue, what was
// measured in each one, and whom to thank (bitbaum/klangy, player/data/). The
// files themselves lie here, in site/audio/, and Klangy plays them from here.
// This takes its newest catalogue over for the site's own small player, and
// writes the credits that stand beside the files. The music of our own Worlds
// is only here, and stays.
//   node scripts/music-from-klangy.mjs                      from klangy.orangecat.ch
//   node scripts/music-from-klangy.mjs ../klangy/player/    from a checkout
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { creditsText, defineCatalogue } from "@bitbaum/soundkit";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "../site");
const OURS = "https://github.com/bitbaum/tlonix/";
// What the small player uses of a measurement: how alike two pieces sound, and
// how one leads into the next. The rest (Klangy mixes with it) stays there.
const HEARD = "motion bright range ear notesIn notesOut enters leaves".split(" ");

export const credits = (music) =>
  creditsText(defineCatalogue(music), {
    heading: "Music on this site",
    intro:
      "{n} recordings, each one hosted here under a licence that lets a site with paid services share it: public domain, " +
      "CC0, CC BY or CC BY-SA, never NonCommercial or NoDerivatives. Each licence was read on the page named under " +
      'Source on the date the catalogue records (data/music.json, field "checked"). The site plays them only when a ' +
      "visitor presses play; the next piece is drawn by weighted chance from the hour, the weather, the season and the " +
      "World on screen, and a visitor can narrow it by mood, region and genre, or choose a piece by hand. Klangy " +
      "(https://klangy.orangecat.ch) plays them from here too.",
  });

async function main(from) {
  const take = async (name) => {
    if (!/^https?:/.test(from)) return JSON.parse(readFileSync(join(from, name), "utf8"));
    const answer = await fetch(new URL(name, from));
    if (!answer.ok) throw new Error(`${answer.url}: ${answer.status}`);
    return answer.json();
  };
  const theirs = await take("data/music.json");
  const measured = (await take("data/music-sound.json")).tracks;
  const here = JSON.parse(readFileSync(join(SITE, "data/music.json"), "utf8"));
  const own = here.tracks.filter((t) => t.source.startsWith(OURS));
  const music = { ...theirs, tracks: [...theirs.tracks, ...own] };

  const lines = music.tracks.flatMap(({ id }) => {
    const m = measured[id];
    if (!m) return [];
    const kept = Object.fromEntries(HEARD.filter((k) => k in m).map((k) => [k, m[k]]));
    return `${JSON.stringify(id)}: ${JSON.stringify(kept)}`;
  });
  writeFileSync(join(SITE, "data/music.json"), JSON.stringify(music, null, 1) + "\n");
  writeFileSync(join(SITE, "data/music-sound.json"), `{"tracks": {\n${lines.join(",\n")}\n}}\n`);
  writeFileSync(join(SITE, "audio/CREDITS.txt"), credits(music));
  console.info(`${music.tracks.length} recordings, ${lines.length} of them measured`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main(process.argv[2] ?? "https://klangy.orangecat.ch/");
