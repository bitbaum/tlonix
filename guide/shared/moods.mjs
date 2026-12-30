// Moods: one wish ("autumn", "cosy evening", "focus") as a bundle of catalogue
// values, applied at once with the usual Keep and Undo and no model. The same
// code runs in the window (to show the mood while you type) and in the
// service (to apply it), so what is shown is what is done.
//
// A mood's value for a setting is one of:
//   a value the catalogue accepts     "dark", "#E8C07A", true, 3400
//   { "by": n }                       a number moved from where it was
//   { "next": true }                  the next choice after the current one
//
// "A bit less" and "a bit more" scale the whole bundle: numbers move part of
// the way (or further), and a choice or a switch stays as it was below half.

import { match, normalise } from "./match.mjs";

// Words that say "a mood" without naming one: "make it feel like autumn".
const MOOD_WORDS = ["feel", "feels", "feeling", "look", "looks", "mood", "vibe", "vibes", "mode", "atmosphere", "style", "kind", "sort", "something", "go", "give", "get", "let", "lets", "us", "im", "going", "time", "do", "with", "at", "now", "really", "very", "just", "all", "everything"];
// The same for the languages of the i18n hook: "um pouco aconchegante", "etwas gemütlicher".
const MOOD_WORDS_I18N = {
  de: ["ein", "eine", "etwas", "bisschen", "mehr", "mach", "mache", "es", "bitte", "wie", "im", "der", "die", "das", "und"],
  fr: ["un", "une", "peu", "plus", "le", "la", "les", "du", "des", "comme", "fais", "rends", "sil", "plait", "et"],
  es: ["un", "una", "poco", "mas", "el", "la", "los", "las", "algo", "como", "hazlo", "por", "favor", "y"],
  pt: ["um", "uma", "pouco", "mais", "o", "os", "as", "algo", "como", "deixa", "faz", "por", "favor", "e"],
};
export const STOP_ALL = [...MOOD_WORDS, ...Object.values(MOOD_WORDS_I18N).flat()];
export const LEVEL_STEP = 1 / 3;
export const LEVELS = { min: LEVEL_STEP, max: 1 + 2 * LEVEL_STEP };

/** The moods as the matcher sees them: every language's words count. */
export function matchable(moods) {
  return moods.map((m) => ({ ...m, synonyms: [...(m.synonyms || []), ...Object.values(m.i18n || {}).flat()] }));
}

/** Rank moods for what was typed, as settings are ranked. */
export function matchMoods(moods, query, { min = 0.6, limit = 3 } = {}) {
  return match(moods, query, { min, limit, extraStop: STOP_ALL }).map((h) => ({ mood: h.setting, score: h.score }));
}

/** Is the best mood clear enough to apply on Enter, ahead of the settings? */
export function confidentMood(moodHits, settingHits = []) {
  const [a, b] = moodHits;
  if (!a || a.score < 0.75) return false;
  if (b && a.score - b.score < 0.08) return false;
  const s = settingHits[0]?.score ?? 0;
  // A setting named as clearly wins: "dark mode" is the theme, not a mood.
  return a.score >= s + 0.05;
}

const clamp = (s, v) => Math.min(s.max, Math.max(s.min, v));
const onStep = (s, v) => {
  const n = Math.round((v - s.min) / s.step) * s.step + s.min;
  return Number(n.toFixed(6));
};

function nextChoice(s, cur) {
  const opts = (s.options || []).map((o) => o.value).filter((v) => v !== "auto" && v !== "drawn");
  if (!opts.length) return cur;
  const i = opts.indexOf(cur);
  return opts[(i + 1) % opts.length];
}

/** The full-strength value a mood asks of one setting, given what was there. */
export function target(s, spec, before) {
  if (spec && typeof spec === "object" && "by" in spec) {
    const b = Number(before);
    return clamp(s, onStep(s, (Number.isFinite(b) ? b : (s.min + s.max) / 2) + spec.by));
  }
  if (spec && typeof spec === "object" && spec.next) return nextChoice(s, before);
  return spec;
}

/**
 * The changes for a mood at a level (1 = as written). before: id -> the value
 * before any preview, so "a bit less" scales from what the person had.
 */
export function resolve(mood, byId, before, level = 1) {
  const out = [];
  for (const [id, spec] of Object.entries(mood.changes)) {
    const s = byId.get(id);
    if (!s) continue;
    const b = before[id];
    const t = target(s, spec, b);
    let v;
    if (s.type === "number" && Number.isFinite(Number(b)) && Number.isFinite(Number(t))) {
      v = clamp(s, onStep(s, Number(b) + (Number(t) - Number(b)) * level));
    } else v = level >= 0.5 ? t : b;
    if (v !== undefined && v !== null) out.push({ id, value: v });
  }
  return out;
}

function label(s, v) {
  return s.options?.find((o) => o.value === v)?.label ?? String(v);
}

function warmth(k) {
  return k <= 3000 ? "very warm evening light" : k <= 4000 ? "warm evening light" : "soft evening light";
}

/** The mood in a few words, from its own values: "moon gold accent, Lake of stars, warm evening light". */
export function describe(mood, byId) {
  const c = mood.changes;
  const parts = [];
  const add = (p) => p && !parts.includes(p) && parts.push(p);
  for (const [id, spec] of Object.entries(c)) {
    const s = byId.get(id);
    if (!s) continue;
    const by = spec && typeof spec === "object" && "by" in spec ? spec.by : null;
    switch (id) {
      case "theme":
        add(spec === "auto" ? "light and dark by the sun" : spec === "dark" ? "dark" : "light");
        break;
      case "accent":
        add(spec === "scheme" ? "the scheme's own accent" : `${label(s, spec).toLowerCase()} accent`);
        break;
      case "world":
        add(spec && spec.next ? "the next World" : label(s, spec));
        break;
      case "nightLight":
        add(spec ? warmth(c.nightLightWarmth ?? 4500) : "no night light");
        break;
      case "nightLightWarmth":
        if (!("nightLight" in c)) add(warmth(spec));
        break;
      case "brightness":
        add(by != null ? (by < 0 ? "dimmer" : "brighter") : `brightness ${spec}%`);
        break;
      case "textSize":
        add(by != null ? (by > 0 ? "larger text" : "smaller text") : `${spec} pt text`);
        break;
      case "scale":
        add(by != null && by > 0 ? "everything larger" : null);
        break;
      case "cursorSize":
        add("a bigger pointer");
        break;
      case "animationSpeed":
        add(spec === 0 ? "no animations" : spec > 1 ? "slower motion" : spec < 1 ? "quicker motion" : "normal motion");
        break;
      case "doNotDisturb":
        add(spec ? "no notifications" : "notifications on");
        break;
      case "volume":
        add(by != null ? (by < 0 ? "quieter" : "louder") : `volume ${spec}%`);
        break;
      case "panelHiding":
        add(spec === "none" ? "the panel always shown" : "the panel tucked away");
        break;
      case "powerProfile":
        add(spec === "power-saver" ? "saving power" : spec === "performance" ? "full performance" : "balanced power");
        break;
      case "screenOff":
        add(`the screen off after ${spec} min`);
        break;
      case "displayArrangement":
        add(spec === "mirror" ? "the screen mirrored" : label(s, spec).toLowerCase());
        break;
      case "formats":
      case "dateFormat":
      case "numberFormat":
        add(`formats of ${byId.get("language")?.options?.find((o) => o.value === spec)?.label ?? spec}`);
        break;
      case "units":
        add(label(s, spec).toLowerCase() === "metric" ? "metric units" : "US units");
        break;
      case "paperSize":
        add(`${label(s, spec)} paper`);
        break;
      case "wallpaperLook":
        add(spec === "still" ? "a wallpaper that stands still" : spec === "calm" ? "a calmer wallpaper" : spec === "full" ? "a wallpaper full of life" : "the wallpaper as this computer can");
        break;
      default:
        add(`${s.name.toLowerCase()} ${label(s, spec)}`);
    }
  }
  return parts.join(", ");
}

/** Every value checked against the catalogue: a broken mood is a failed build, not a surprise. */
export function checkMoods(moods, byId) {
  const problems = [];
  const ids = new Set();
  for (const m of moods) {
    if (ids.has(m.id)) problems.push(`${m.id}: twice`);
    ids.add(m.id);
    if (!m.name || !m.synonyms?.length) problems.push(`${m.id}: a name and words for it`);
    for (const [id, spec] of Object.entries(m.changes || {})) {
      const s = byId.get(id);
      if (!s) {
        problems.push(`${m.id}: no setting ${id}`);
        continue;
      }
      if (s.level === "system") problems.push(`${m.id}: ${id} changes the system`);
      if (spec && typeof spec === "object") {
        if ("by" in spec && s.type !== "number") problems.push(`${m.id}: ${id} is not a number`);
        if (spec.next && !s.options) problems.push(`${m.id}: ${id} has no choices`);
        continue;
      }
      if (s.type === "number" && !(spec >= s.min && spec <= s.max)) problems.push(`${m.id}: ${id} ${spec} outside ${s.min}–${s.max}`);
      if (s.type === "toggle" && typeof spec !== "boolean") problems.push(`${m.id}: ${id} must be true or false`);
      if ((s.type === "choice" || s.type === "color") && s.options && !s.options.some((o) => o.value === spec)) problems.push(`${m.id}: ${id} ${spec} is not a choice`);
    }
    for (const [lang, words] of Object.entries(m.i18n || {})) {
      if (!/^[a-z]{2}$/.test(lang)) problems.push(`${m.id}: language ${lang}`);
      for (const w of words) if (normalise(w) !== w) problems.push(`${m.id}: write "${w}" as the matcher reads it (${normalise(w)})`);
    }
  }
  return problems;
}
