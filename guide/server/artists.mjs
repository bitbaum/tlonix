// Who is meant by "Aphex Twin", also misspelled or misheard, and what kind of
// music that is. Known on this computer (../artists.json, from Wikidata by
// scripts/artists.mjs): nobody is asked, and nobody learns the name.

import { readFile } from "node:fs/promises";

export const words = (s) => String(s).toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[’'`´]/g, "").replace(/&/g, " and ").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export const plain = (s) => words(s).join(" ");

/** As it sounds, roughly: "aphex" and "afex", "billie" and "billy" are one. */
export const sound = (s) =>
  words(s)
    .join("")
    .replace(/ph/g, "f")
    .replace(/ck|c(?![eiyh])|q/g, "k")
    .replace(/[yj]/g, "i")
    .replace(/ie/g, "i")
    .replace(/z/g, "s")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1");

/** How alike two words are, 0 to 1: the changes it takes from one to the other. */
export function alike(a, b, atLeast = 0) {
  const long = Math.max(a.length, b.length);
  if (!long) return 0;
  if (1 - Math.abs(a.length - b.length) / long < atLeast) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / long;
}
export const NEAR = 0.8; // less than that is another word
const FAMED = 4000; // of the list, whose surname is enough

let loaded;
const list = () =>
  (loaded ??= readFile(new URL("../artists.json", import.meta.url), "utf8").then((t) => {
    const { kinds, artists } = JSON.parse(t);
    const all = artists.map(([name, k]) => ({ name, kinds: k.map((i) => kinds[i]), plain: plain(name).replace(/^the /, ""), sound: sound(name), surname: /\s/.test(name.trim()) ? sound(name.trim().split(/\s+/).at(-1)) : "" }));
    return { all, kinds: new Set(kinds.map((k) => k.replace(/ music$/, ""))) };
  }));

/**
 * The artist these words name: { name, kinds, sure }, or null. `sure`: written
 * like that; else it only sounds like them. The best known one wins.
 */
export async function artistNamed(text) {
  const want = plain(text).replace(/^the /, "");
  if (want.length < 2) return null;
  const { all, kinds } = await list();
  if (kinds.has(want)) return null; // "play soul" is the music, though somebody is called that
  const exact = all.find((a) => a.plain === want) ?? all.find((a) => a.plain.replaceAll(" ", "") === want.replaceAll(" ", ""));
  if (exact) return { name: exact.name, kinds: exact.kinds, sure: true };
  const heard = sound(text);
  // "Bowie", "Mozart": the surname of somebody very well known.
  let found = want.length < 4 || want.includes(" ") ? null : all.slice(0, FAMED).find((a) => a.surname === heard);
  // A short word is near to many names, so it must sound just like one.
  if (!found && heard.length >= 5) {
    let best = heard.length < 6 ? 1 : NEAR;
    for (const a of all) {
      const s = alike(heard, a.sound, best);
      if (s < best || (s === best && found)) continue;
      [best, found] = [s, a];
    }
  }
  return found ? { name: found.name, kinds: found.kinds, sure: false } : null;
}
