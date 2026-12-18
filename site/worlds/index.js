// The registry of Worlds, and the one rule that says which of them is today's.
//
// The data (registry.js, and the same thing as registry.json for the desktop) is generated from
// each World's manifest.json by tools/build.mjs. The rule below is written by hand and is the only
// definition of "today's World": the site and the desktop both run these lines on the same
// registry, so they cannot disagree. See SPEC.md, "Today's World".
import { REGISTRY } from "./registry.js";

export const WORLDS = REGISTRY.worlds;
export const byId = (id, registry = WORLDS) => registry.find((w) => w.id === id) || null;

// Whole days since 1970-01-01 in UTC: the same number everywhere on Earth at the same instant.
export const utcDay = (date = new Date()) => Math.floor(date.getTime() / 86400000);

// A 32-bit hash of a string (FNV-1a, then a final mix). Integer arithmetic only, so every
// JavaScript engine (a browser, node, QML's) gives the same bits.
export function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

// The draw for one day: every World draws a lot, hash32("<utcDay>:<id>"); the highest lot wins, the
// next highest is the runner-up (ties go to the id that sorts first). A World's lot depends only on
// the day and its own id, so the order of the registry does not matter, and adding a World changes
// only the days on which the new World places.
export function draw(day, registry) {
  let first = null, second = null, a = -1, b = -1;
  for (const w of registry) {
    const lot = hash32(`${day}:${w.id}`);
    if (lot > a || (lot === a && w.id < first.id)) { second = first; b = a; first = w; a = lot; }
    else if (lot > b || (lot === b && w.id < second.id)) { second = w; b = lot; }
  }
  return [first, second];
}

// Today's World: the winner of today's draw; but if yesterday's draw had the same winner, the
// runner-up, so that a World seldom comes two days running. A pure function of the UTC day and the
// registry: the site and the desktop get the same answer.
export function worldOfDay(date = new Date(), registry = WORLDS) {
  const day = utcDay(date), [first, second] = draw(day, registry);
  return second && draw(day - 1, registry)[0] === first ? second : first;
}

// The day's seed, 0..1: what makes Tuesday's forest differ from Monday's (uSeed). Same portability.
export const seedOfDay = (date = new Date()) => hash32(`seed:${utcDay(date)}`) / 4294967296;
