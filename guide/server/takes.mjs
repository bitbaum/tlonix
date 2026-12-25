// What is said to Virgil, from the words to the one line that answers them:
// the reader (reader.mjs), the record (acts.mjs) and the history of kept
// settings (state.mjs) put together. The line is written here, by code, from
// what was read back from the computer; a model never writes it.

import { join } from "node:path";
import { Acts, fileStore } from "./acts.mjs";
import { normalise } from "../shared/match.mjs";
import { clauses } from "../shared/reflex.mjs";
import { say, sayChange } from "./catalogue.mjs";
import { clockHand } from "./clock.mjs";
import { call } from "./dbus.mjs";
import { run } from "./drivers.mjs";
import { settingHand } from "./hands.mjs";
import { aboutMemory } from "./memory.mjs";
import { frontWindow, windowHand } from "./kwin.mjs";
import { findToOpen, launch, menuApps } from "./open.mjs";
import { openHand, radioHand, soundHand } from "./programs.mjs";
import { Reader } from "./reader.mjs";
import { webApp } from "./apps.mjs";
import { addedWebApps, addWebApp, removeWebApp } from "./webapps.mjs";

const kwinKey = (name) => call("org.kde.kglobalaccel", "/component/kwin", "org.kde.kglobalaccel.Component", "invokeShortcut", "s", [name]);

/** Lock, sleep, a picture of the screen, all windows: done, with no way back but one's own. */
function sessionHand() {
  const DO = {
    lock: () => run("loginctl", ["lock-session"]),
    sleep: () => run("systemctl", ["suspend"]),
    screenshot: () => launch("spectacle", []),
    desktop: () => kwinKey("Show Desktop"),
    overview: () => kwinKey("Overview"),
  };
  return { lane: () => "session", see: async () => null, now: async () => null, go: (p) => DO[p.do.to]() };
}

/** A web app in the menu, or not. */
function webHand() {
  const put = (id, there) => (there ? addWebApp(id) : removeWebApp(id));
  return {
    lane: () => "programs",
    see: async () => null,
    now: async (p) => (await addedWebApps()).includes(p.do.id),
    aim: (p) => p.do.to,
    go: (p) => put(p.do.id, p.do.to),
    back: (p) => put(p.do.id, p.from),
  };
}

/** A length of time as one says it: "1 hour 20 minutes". */
export function lasting(seconds) {
  const parts = [
    [Math.floor(seconds / 3600), "hour"],
    [Math.floor((seconds % 3600) / 60), "minute"],
    [seconds % 60, "second"],
  ];
  return parts.filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`).join(" ");
}

const WINDOW = { left: "The window is on the left.", right: "The window is on the right.", maximise: "The window is as large as the screen.", minimise: "The window is out of the way.", fullscreen: "The window fills the screen.", screen: "The window is on the other screen.", close: "The window was asked to close." };
const SESSION = { lock: "Locked.", sleep: "Good night.", screenshot: "The screenshot tool is open.", desktop: "Here is the desktop.", overview: "Here are your windows." };
// After these a clause may mean the opposite, or not yet: nothing happens before the end.
const HOLDS = /\b(but|only|except|if|unless|until|when|not|aber|nur|ausser|wenn|falls|bis|nicht|mais|seulement|sauf|si|jusqua|quand|pas|pero|solo|excepto|hasta|cuando|mas|so|apenas|exceto|se|ate|quando|nao)\b/;
const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export class Takes {
  constructor({ catalogue, moods, state, radio, doing, dir, events, log = () => {}, first = "en", hands, more = {}, front = frontWindow, apps = menuApps }) {
    Object.assign(this, { catalogue, moods, state, events, log, apps });
    this.known = [];
    this.gone = new Set(); // kept changes from elsewhere that were taken back already
    this.record = new Acts({
      hands: hands ?? { set: settingHand(state), window: windowHand(), timer: clockHand("timer"), alarm: clockHand("alarm"), open: openHand(), sound: soundHand(run), music: radioHand(radio), session: sessionHand(), web: webHand(), ...more },
      store: fileStore(join(dir, "acts.jsonl")),
      log,
    });
    this.reader = new Reader({
      catalogue,
      moods,
      read: (id) => state.read(id),
      first,
      acts: { do: (what) => this.do(what), undo: () => this.undo() },
      // Asked again only when the words name something: a new program is found, and plain words wait for nobody.
      knows: (name) => this.known.has(name.toLowerCase()),
      music: (action) => doing.klangy(action),
      window: async () => (await front()) ?? { id: "none" },
    });
  }

  async open() {
    await this.record.open();
    await this.look();
    return this;
  }

  /** The names of the programs here. */
  async look() {
    this.known = new Set((await this.apps()).filter((a) => !a.hidden).flatMap((a) => [a.name, a.also].filter(Boolean).map((n) => n.toLowerCase())));
  }

  async do(what) {
    // What is still being tried in the window is kept first, or it would be
    // written over this when the window closes.
    if (this.state.pending.size) await this.state.keep();
    const act = await this.record.do(what);
    // Still being said: into the history only once it is known to stay.
    if (this.live && this.live.take === what.take) this.live.acts.push(act);
    else await this.write(act, "done");
    return act;
  }

  /** Takes a web app out of the menu, so that "undo" brings it back. */
  async removeWeb(id) {
    const act = await this.record.do({ by: "model", parts: [{ hand: "web", do: { id, name: webApp(id)?.name ?? id, to: false } }] });
    if (act.parts[0].state === "failed") throw new Error(act.parts[0].error);
    return { removed: id, sentence: this.says(act.parts[0]) };
  }

  /**
   * What he keeps about the person (memory.mjs), or forgets, so that "undo"
   * takes it back. items: from fresh(), or lines that are there. The sentence.
   */
  async mind(items, to, how = {}) {
    const act = await this.record.do({ ...how, parts: items.map((i) => ({ hand: "memory", do: { ...i, to } })) });
    const failed = act.parts.find((p) => p.state === "failed");
    if (failed) throw new Error(failed.error);
    return items.length > 1 ? `Forgotten: all ${items.length} things you told me about yourself.` : this.says(act.parts[0]);
  }

  /** Settings go into the history the window shows, with the values to go back to. */
  async write(act, now) {
    const parts = act.parts.filter((p) => p.hand === "set" && p.state === now && this.catalogue.byId.get(p.do.id)?.keep !== false);
    if (!parts.length) return;
    const s = (p) => this.catalogue.byId.get(p.do.id);
    const back = now === "back";
    const before = Object.fromEntries(parts.map((p) => [p.do.id, back ? { live: p.now, file: p.do.to } : { live: p.from, file: p.was.kept ?? null }]));
    const text = parts.map((p) => (back ? sayChange(s(p), p.now, p.from) : sayChange(s(p), p.from, p.now))).join("; ");
    const id = await this.state.commit(back ? `Undo: ${text}` : text, before).catch((e) => void this.log(`history: ${e.message}`));
    if (id) (act.kept ??= []).push(id), await this.record.write(act);
    this.events?.emit("recent", null);
  }

  /** The newest thing, of any kind: tried in the window, said, or kept some other way. */
  async undo() {
    const { state, record } = this;
    if (state.pending.size) {
      const items = state.card().items;
      await state.undoPending();
      return { text: `Back as it was: ${items.map((i) => `${i.name} ${i.from}`).join(", ")}.` };
    }
    const act = record.newest();
    const ours = new Set(record.list.flatMap((a) => a.kept ?? []));
    const other = (await state.recent()).find((r) => r.undoable && !ours.has(r.commit) && !this.gone.has(r.commit) && !r.text.startsWith("Undo: "));
    if (other && (!act || other.at > act.at)) {
      await state.undoKept(other.commit);
      this.gone.add(other.commit);
      return { text: `Taken back: ${other.text}.` };
    }
    const r = await record.undo();
    if (r.act) await this.write(r.act, "back");
    return r;
  }

  // ── the line ──────────────────────────────────────────────────────────────
  /** One part of an act that is so, in a sentence. */
  says(p) {
    const d = p.do;
    switch (p.hand) {
      case "set": {
        const s = this.catalogue.byId.get(d.id);
        return p.state === "same" ? `${s.name} is ${say(s, p.now)} already.` : `${sayChange(s, p.from, p.now)}.`;
      }
      case "timer":
        return `${upper(lasting(d.seconds))}, from now.`;
      case "alarm":
        return `The alarm rings at ${d.at}.`;
      case "window":
        return WINDOW[d.to];
      case "session":
        return SESSION[d.to];
      case "open":
        return `${d.name} is open.`;
      case "sound":
        return d.to === "off" ? "The sound is off." : "The sound is on.";
      case "music":
        return p.said || (p.now ? `Playing ${p.now}.` : "Stopped.");
      case "product":
        return `Done: ${d.title}.`;
      case "web":
        return d.to ? `${d.name} is in your apps now.` : `${d.name} is gone from your apps.`;
      case "memory":
        return `${d.to ? "Remembered" : "Forgotten"}: “${d.text}”`;
    }
  }

  /** What a part is called when it is taken back or could not be done. */
  names(p) {
    const d = p.do;
    if (p.hand === "set") return this.catalogue.byId.get(d.id).name;
    return { timer: () => `the timer for ${lasting(d.seconds)}`, alarm: () => `the alarm at ${d.at}`, window: () => "the window", open: () => d.name, sound: () => "the sound", music: () => "the music", product: () => `“${[d.title, d.args?.title].filter(Boolean).join(": ")}”`, web: () => (d.to ? `adding ${d.name}` : `removing ${d.name}`), session: () => "that", memory: () => (d.text ? `“${d.text}”` : d.to ? "what you had me remember" : "what you had me forget") }[p.hand]();
  }

  done(act) {
    const ok = act.parts.filter((p) => p.state === "done" || p.state === "same");
    const not = act.parts.filter((p) => p.state === "failed");
    const mood = act.by.startsWith("mood:") && this.moods.byId.get(act.by.slice(5));
    const out = mood && ok.length ? [`${mood.name}: ${mood.say}.`] : ok.map((p) => this.says(p));
    // In a mood, what this computer does not have is no news.
    if (!mood || !ok.length) for (const p of not) out.push(`${upper(this.names(p))}: ${p.error}.`);
    return out;
  }

  async undone(r) {
    if (r.text) return [r.text];
    if (r.cannot) {
      const what = this.names(r.cannot.parts.find((p) => p.state === "done"));
      await this.record.letGo(r.cannot);
      return [`I cannot take back ${what}.${r.before ? ` Say undo again for what came before: ${this.names(r.before.parts.find((p) => p.state === "done"))}.` : ""}`];
    }
    if (!r.act) return ["There is nothing to undo."];
    const back = r.act.parts.filter((p) => p.state === "back");
    const set = back.filter((p) => p.hand === "set");
    const out = [];
    if (set.length) out.push(`Back as it was: ${set.map((p) => `${this.names(p)} ${say(this.catalogue.byId.get(p.do.id), p.from)}`).join(", ")}.`);
    for (const p of back.filter((p) => p.hand !== "set")) out.push(`Taken back: ${this.names(p)}.`);
    for (const p of r.left) out.push(p.state === "failed" ? `${upper(this.names(p))}: ${p.error}.` : `You changed ${this.names(p)} since, so it stays.`);
    return out;
  }

  /**
   * The words of a take that is still being said, as they were heard just now.
   * A clause happens when it is over, two readings in a row agree on it, and
   * it can be taken back in a blink. Answers how many letters of the words are
   * so by now. Whatever the last reading says differently is put right at the
   * end (take).
   */
  async along(words, { take, front } = {}) {
    if (this.live?.take !== take) this.live = { take, done: [], acts: [], before: [], last: this.reader.last, off: false };
    const { live } = this;
    const all = clauses(words);
    const now = all.map((c) => normalise(c.text));
    const { before } = live;
    live.before = now;
    if (HOLDS.test(normalise(words)) || aboutMemory(words) || live.done.some((c, i) => c !== now[i])) live.off = true;
    for (let i = live.done.length; !live.off && i < all.length && all[i].closed && now[i] === before[i]; i++) {
      const r = await this.reader.early(all[i].text, { take, front, nth: i });
      if (r.did) live.done.push(now[i]);
      else live.off = true;
    }
    return live.done.length && live.done.every((c, i) => c === now[i]) ? all[live.done.length - 1].to : 0;
  }

  /** Thrown away with Esc: what was done along the way goes back too. */
  async drop(take) {
    const { live } = this;
    if (live?.take !== take) return;
    this.live = null;
    this.reader.takes.delete(take);
    this.reader.last = live.last;
    if (live.acts.length) await this.record.undo({ take });
  }

  /** The end of a take that began to happen while it was said: what stays of it. */
  async settle(words, take) {
    const { live } = this;
    if (!live || live.take !== take) return { take, acts: [] };
    const now = clauses(words).map((c) => normalise(c.text));
    if (HOLDS.test(normalise(words)) || live.done.some((c, i) => c !== now[i])) {
      // Heard differently in the end: all of it back, and the last reading done as a whole.
      await this.drop(take);
      return { take: `${take}-2`, acts: [] };
    }
    this.live = null;
    for (const act of live.acts) await this.write(act, "done");
    return { take, acts: live.acts };
  }

  /**
   * Words of one take. Answers { text, changed, undo, page, get, print, rest }:
   * text is the line to show, "" when nothing was done; rest is for a model.
   */
  async take(words, { take, how, ended = true, front } = {}) {
    // "Open Blender", installed a minute ago.
    if (ended && /\b(open|start|launch|öffne|starte|ouvre|lance|abre|abrir|inicia)\b/i.test(words)) await this.look();
    const early = await this.settle(words, take);
    take = early.take;
    const r = await this.reader.take(words, { take, how, ended, front });
    const all = [{ acts: early.acts, undone: [], said: [], tries: [] }, r];
    if (ended && r.later.length) all.push(await this.reader.release(r.later, { take, how, front }));
    const lines = [];
    for (const x of all) {
      for (const u of x.undone) lines.push(...(await this.undone(u)));
      for (const a of x.acts) lines.push(...this.done(a));
      for (const s of x.said) lines.push(s.said);
    }
    const tries = all.flatMap((x) => x.tries);
    if (tries.length) await this.state.preview(tries);
    const acts = all.flatMap((x) => x.acts);
    const sets = acts.flatMap((a) => a.parts).filter((p) => p.hand === "set" && ["done", "same"].includes(p.state));
    return {
      text: lines.join(" "),
      // Whether anything is now as it was wished; a line that only explains is not that.
      done: acts.some((a) => a.parts.some((p) => p.state === "done" || p.state === "same")) || all.some((x) => x.undone.some((u) => u.text || (u.act && u.act.parts.some((p) => p.state === "back")))),
      changed: sets.map((p) => p.do.id),
      undo: acts.some((a) => a.parts.some((p) => p.state === "done" && p.back === "now")),
      tried: tries.length > 0,
      ...(acts.some((a) => a.parts.some((p) => p.hand === "session" && ["lock", "sleep"].includes(p.do.to) && p.state !== "failed")) ? { away: true } : {}),
      ...(r.page ? { page: r.page } : {}),
      ...(r.get ? { get: r.get } : {}),
      ...(r.print ? { print: true } : {}),
      rest: r.rest,
    };
  }
}
