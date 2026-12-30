// One reader for everything that is said to Virgil: held key, window, launcher,
// `tlonix-guide say`. What is certain is done at once, through the record
// (acts.mjs); what is not goes to a model, told what was done already.
//
// It answers in facts, not in sentences:
//   acts   what was done, as the record has it
//   undone what was taken back: { act, left } | { cannot, before } | {}
//   later  what waits until the person lets go: closing, sleeping, locking
//   tries  screen settings, which ask "keep this?" and go back by themselves
//   page   a page of the window to open, with a place in it
//   get    an app to offer, by name
//   print  finding a printer was asked for
//   rest   words that are left, for a model

import { asks, confident, direction, match, normalise, OFF, ON, typedNumber } from "../shared/match.mjs";
import { confidentMood, LEVEL_STEP, LEVELS, matchMoods, resolve } from "../shared/moods.mjs";
import { pageNamed, placeNamed } from "../shared/pages.mjs";
import { printWish } from "../shared/play.mjs";
import { moved, read, unfold } from "../shared/reflex.mjs";

// Not while the person is still speaking: it cannot be taken back.
const waits = (a) => a.act === "session" || a.act === "screenshot" || (a.act === "window" && a.to === "close");
const EARLY = new Set(["set", "again", "mood", "window", "mute"]);
const leave = (out, words) => void (out.rest = [out.rest, words].filter(Boolean).join(", "));
const nothing = () => ({ acts: [], undone: [], later: [], said: [], tries: [], rest: "" });

export class Reader {
  /**
   *   catalogue, moods   as loaded; read(id) gives the value of a setting now
   *   acts               the record
   *   knows(name)        is this a program or service here?
   *   music(action)      Klangy takes it and says so, or null: then the radio does
   *   window()           the window in front, { id }, or null
   */
  constructor({ catalogue, moods, acts, read, knows = () => false, music = async () => null, window = async () => null, first = "en" }) {
    Object.assign(this, { catalogue, moods, acts, read, knows, music, window, first });
    this.last = null; // what "more" and "a bit less" are about
    this.takes = new Map(); // take → how many clauses were acted on
  }

  /**
   * The words so far of one take. `ended`: nothing more is coming. Called again
   * with more words of the same take it goes on where it was; nothing is done
   * twice.
   */
  async take(text, { take = null, how = "typed", ended = true, front } = {}) {
    const words = String(text || "").trim();
    const out = nothing();
    const skip = this.takes.get(take) ?? 0;
    if (ended) this.takes.delete(take);
    if (!words) return out;
    const whole = ended && !skip;
    if (whole) {
      const page = pageNamed(words);
      if (page) return { ...out, page: { page } };
      if (printWish(words)) return { ...out, print: true };
      // Asked, not wished: "is this too bright?" is answered and changes nothing.
      if (asks(words)) return { ...out, rest: words };
    }
    const ctx = { settings: this.catalogue.settings, moods: this.moods.list, knows: this.knows, first: this.first, last: this.last };
    const r = unfold(words, ctx, { ended, skip });
    if (!ended) this.takes.set(take, r.done);
    const on = { take, how, front, out };
    for (const { clause, action } of r.acts) {
      if (waits(action)) out.later.push({ clause, action });
      else await this.one(action, { ...on, clause });
    }
    if (ended && r.rest) {
      if (whole && !r.acts.length && (await this.named(words, { ...on, clause: words }))) return out;
      leave(out, r.rest);
    }
    return out;
  }

  /**
   * The next clause of a sentence that is still being said, if it is plain and
   * can be taken back in a blink; { did: false } when the rest waits for the end.
   */
  async early(clause, { take, front, nth }) {
    const out = nothing();
    const ctx = { settings: this.catalogue.settings, moods: this.moods.list, knows: this.knows, first: this.first };
    const a = read(clause, ctx);
    const s = a?.act === "set" ? this.catalogue.byId.get(a.id) : null;
    if (!a || !EARLY.has(a.act) || waits(a) || (s && (s.confirm || s.action || s.level !== "user"))) return { ...out, did: false };
    await this.one(a, { take, how: "spoken", front, out, clause });
    this.takes.set(take, nth + 1);
    return { ...out, did: out.acts.length > 0 };
  }

  /** What had to wait until the person let go. */
  async release(later, { take = null, how = "spoken", front } = {}) {
    const out = nothing();
    for (const { clause, action } of later) await this.one(action, { clause, take, how, front, out });
    return out;
  }

  async do(parts, { clause, take, how, out }, last = null) {
    const act = await this.acts.do({ take, text: clause, how, parts, by: last?.mood ? `mood:${last.mood}` : "words" });
    out.acts.push(act);
    this.last = act.parts.some((p) => p.state === "done" || p.state === "same") ? (last ?? { act: act.id }) : this.last;
    return act;
  }

  async one(a, on) {
    const { out, clause } = on;
    const one = (hand, what) => this.do([{ hand, do: what }], on);
    switch (a.act) {
      case "set":
        return this.set(a, on);
      case "again": {
        const l = this.last;
        if (l?.mood) return this.mood(l.mood, Math.min(LEVELS.max, Math.max(LEVELS.min, l.level + a.by * LEVEL_STEP)), on, l.before);
        // "A bit less" after "darker" goes a small step back; "more" goes on.
        if (l?.id) return this.set({ id: l.id, by: a.by * l.by, much: a.by < 0 ? "bit" : l.much }, on, l.by);
        return leave(out, clause);
      }
      case "mood":
        return this.mood(a.id, 1, on);
      case "undo":
      case "no":
        out.undone.push(await this.acts.undo());
        this.last = null;
        return;
      case "yes":
        return;
      case "mute":
        return one("sound", { to: a.to ? "off" : "on" });
      case "window": {
        if (a.to === "desktop" || a.to === "overview") return one("session", { to: a.to });
        const w = on.front ?? (await this.window());
        return one("window", { to: a.to, ...(w?.id ? { id: w.id } : {}) });
      }
      case "timer":
        return one("timer", { seconds: a.seconds });
      case "alarm":
        return one("alarm", { at: a.at });
      case "open":
        return one("open", { name: a.name });
      case "session":
        return one("session", { to: a.to });
      case "screenshot":
        return one("session", { to: "screenshot" });
      case "get":
        return void (out.get = a.name);
      case "play":
      case "make":
      case "music": {
        const klangy = await this.music(a);
        if (klangy) return void out.said.push(klangy);
        if (a.act === "make" || a.what === "") return leave(out, clause);
        return one("music", a.act === "play" ? { play: a.what } : { do: a.to });
      }
      default:
        return leave(out, clause);
    }
  }

  /** "Warmer" is a lower number of kelvin, and nothing at all while the night light is off: so both. */
  async warmth(a, on, way) {
    const s = this.catalogue.byId.get("nightLightWarmth");
    const lit = await this.read("nightLight");
    // Cooler than no night light at all there is not.
    if (!lit && a.by < 0) return leave(on.out, on.clause);
    const to = lit ? moved(s, await this.read(s.id), -a.by, a.much) : undefined;
    const parts = lit ? [{ hand: "set", do: { id: s.id, to } }] : [{ hand: "set", do: { id: "nightLight", to: true } }];
    return this.do(parts, on, { id: "warmth", by: way, much: a.much });
  }

  async set(a, on, way = a.by) {
    if (a.id === "warmth") return this.warmth(a, on, way);
    const s = this.catalogue.byId.get(a.id);
    // A change of the system is proposed, built and approved: not from here.
    if (!s || s.level !== "user") return leave(on.out, on.clause);
    const to = a.by ? moved(s, await this.read(s.id), a.by, a.much) : a.to;
    // One that may leave the screen black has its own way back, and opening something is not a value.
    if (s.confirm || s.action) return void on.out.tries.push({ id: s.id, value: to });
    return this.do([{ hand: "set", do: { id: s.id, to } }], on, a.by ? { id: s.id, by: way, much: a.much } : null);
  }

  /** Several settings at once. `before`: what was there without the mood; a bit less of it counts from there. */
  async mood(id, level, on, before = null) {
    const { changes } = this.moods.byId.get(id);
    if (!before) {
      const ids = Object.keys(changes).filter((x) => this.catalogue.byId.has(x));
      before = Object.fromEntries(await Promise.all(ids.map(async (x) => [x, await this.read(x).catch(() => undefined)])));
    }
    const parts = resolve({ changes }, this.catalogue.byId, before, level).map((c) => ({ hand: "set", do: { id: c.id, to: c.value } }));
    return this.do(parts, on, { mood: id, level, before });
  }

  /** A whole line that no clause rule took: a place or a setting by its name, "text 14", a mood. True when it was that. */
  async named(text, on) {
    const { out } = on;
    const place = placeNamed(text, { areas: this.catalogue.areas, places: this.catalogue.places, has: (id) => this.catalogue.byId.has(id) });
    if (place) return Boolean((out.page = { page: "settings", ...place }));
    const hits = match(this.catalogue.settings, text, { limit: 3 });
    if (confident(hits)) {
      const s = hits[0].setting;
      // Its name alone shows where it is, also when there is an "off" in the name.
      if (normalise(text) === normalise(s.name)) return Boolean((out.page = { page: "settings", setting: s.id }));
      const to = valueSaid(s, await this.read(s.id).catch(() => undefined), text);
      if (to !== undefined) {
        await this.set({ id: s.id, to }, on);
        return true;
      }
      // A switch by one of its other names, without on or off: here it is.
      if (s.type === "toggle") return Boolean((out.page = { page: "settings", setting: s.id }));
    }
    const moods = matchMoods(this.moods.list, text, { limit: 2 });
    return confidentMood(moods, hits) && Boolean(await this.mood(moods[0].mood.id, 1, on));
  }
}

// "Off while typing" is a condition the switch is there for.
const WHEN = /\b(while|when|with|beim|wahrend|wenn|mit|pendant|quand|avec|mientras|cuando|con|enquanto|quando|com)\b/;
const plain = (q) => q.replace(/\b(the|my|please|bitte|den|die|das|le|la|les|el|los|las|os|as)\b/g, " ").replace(/\s+/g, " ").trim();
const onOrOff = (q) => (ON.test(q) ? true : OFF.test(q) ? false : undefined);
const namesOf = (s) => [s.name, ...(s.synonyms ?? []), ...Object.values(s.i18n ?? {}).flatMap((x) => (Array.isArray(x) ? x : [x.name, ...(x.synonyms ?? [])]))].filter((n) => typeof n === "string").map((n) => plain(normalise(n)));

/**
 * On or off. Some switches have an "off" in their own name: "touchpad off with
 * mouse" and "no popups" ask for the switch, not against it. "Bluetooth off"
 * is no such name: without its "off" it is the switch still.
 */
function switched(s, q) {
  // "Wetter aus dem Internet": from, not off.
  const said = plain(q.replace(/\baus (dem|der|den)\b/g, " "));
  const names = namesOf(s);
  const bare = (n) => plain(n.replace(new RegExp(OFF, "g"), " ").replace(/^turn /, ""));
  const own = names.filter((n) => OFF.test(n) && (WHEN.test(n) || !names.includes(bare(n))) && ` ${said} `.includes(` ${n} `)).sort((a, b) => b.length - a.length)[0];
  if (!own) return onOrOff(said);
  return onOrOff(said.replace(own, " ").replace(/^\s*turn\b/, " ")) ?? true;
}

/** The value a line gives a setting ("text 14", "touchpad tap off"), or undefined. */
export function valueSaid(s, cur, text) {
  if (s.level !== "user") return undefined;
  const q = normalise(text);
  if (s.type === "toggle") return switched(s, q);
  if (s.type === "number") {
    const n = typedNumber(q);
    if (n !== null) return n >= s.min && n <= s.max ? n : undefined;
    const way = direction(text);
    return way && Number.isFinite(Number(cur)) ? moved(s, cur, way) : undefined;
  }
  // "Faster" is "Fast", "métrico" is "Metric": a label may be the start of what was said.
  const says = (label) => ` ${q}`.includes(` ${label}`) && (label.length > 3 || ` ${q} `.includes(` ${label} `));
  return s.options?.find((o) => o.value !== cur && (says(normalise(o.label)) || q.split(" ").includes(normalise(String(o.value)))))?.value;
}
