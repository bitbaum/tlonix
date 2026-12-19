// Applying a mood: its values for this machine, previewed like any other
// change, so Keep, Undo, Recently and closing the window treat it the same.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkMoods, describe, LEVELS, matchable, resolve } from "../shared/moods.mjs";

const here = join(dirname(fileURLToPath(import.meta.url)), "..", "moods.json");

export function loadMoods(catalogue, path = here) {
  const list = matchable(JSON.parse(readFileSync(path, "utf8")).moods);
  const problems = checkMoods(list, catalogue.byId);
  if (problems.length) throw new Error(`moods.json: ${problems.join("; ")}`);
  for (const m of list) m.say = describe(m, catalogue.byId);
  return { list, byId: new Map(list.map((m) => [m.id, m])) };
}

/** What the window needs to match and show moods. */
export function publicMoods(moods) {
  return moods.list.map(({ id, name, synonyms, say }) => ({ id, name, synonyms, say }));
}

/**
 * Preview a mood at a level (1 as written; "a bit less" is lower). A
 * different mood first puts back what the last one changed and this one
 * does not, so trying moods one after another never piles them up.
 */
export async function applyMood(state, moods, id, level = 1) {
  const mood = moods.byId.get(id);
  if (!mood) throw new Error(`no mood "${id}"`);
  level = Math.min(LEVELS.max, Math.max(LEVELS.min, Number(level) || 1));
  if (state.mood && state.mood.id !== id) {
    const stale = [...state.pending.entries()].filter(([sid, p]) => p.source === "mood" && !(sid in mood.changes)).map(([sid]) => sid);
    await state.putBack(stale);
  }
  const before = {};
  for (const sid of Object.keys(mood.changes)) {
    if (!state.cat.byId.has(sid)) continue;
    before[sid] = state.pending.has(sid) ? state.pending.get(sid).before : await state.read(sid).catch(() => undefined);
  }
  const changes = resolve(mood, state.cat.byId, before, level);
  state.mood = { id, name: mood.name, say: mood.say, level };
  return state.preview(changes, "mood");
}
