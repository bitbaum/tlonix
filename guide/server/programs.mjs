// Programs and sound, as hands of the record (acts.mjs).
//
// A program is open when its window is there, not when it was started. Undo
// closes only a window that this act brought: one that was open before, or
// that may belong to something else, stays.

import { basename } from "node:path";
import { askKwin } from "./kwin.mjs";
import { findToOpen, openThing } from "./open.mjs";

const settle = (ms) => new Promise((r) => setTimeout(r, ms));

const WINDOWS = `
  var out = [], all = workspace.windowList();
  for (var i = 0; i < all.length; i++) if (all[i].normalWindow) out.push({ id: String(all[i].internalId), app: String(all[i].desktopFileName || all[i].resourceClass), front: all[i] === workspace.activeWindow });
  return out;
`;
const CLOSE = `
  var all = workspace.windowList();
  for (var i = 0; i < all.length; i++) if (String(all[i].internalId) === args.id) all[i].closeWindow();
`;

/** Open a program or a web service by name: { name }. */
export function openHand({ ask = askKwin, find = findToOpen, open = openThing, patience = 12000, sure = 2500 } = {}) {
  const windows = () => ask(WINDOWS);
  return {
    lane: () => "programs",
    async see(p) {
      const found = await find(p.do.name);
      if (!found) throw new Error(`there is no app here called "${p.do.name}"`);
      p.do.name = found.name;
      p.do.found = found;
      return { windows: (await windows()).map((w) => w.id) };
    },
    async now(p) {
      return p.window ? (await windows()).some((w) => w.id === p.window) : false;
    },
    async go(p) {
      const { found } = p.do;
      const own = found.kind === "app" ? basename(found.file, ".desktop").toLowerCase() : null;
      // A tab in a terminal that was open: there is no window to wait for, or to close.
      if ((await open(found))?.tab) return void (p.back = "none");
      const t0 = Date.now();
      for (let ms = 60; Date.now() - t0 < patience; ms = Math.min(ms * 1.3, 400)) {
        const all = await windows();
        const fresh = all.filter((w) => !p.was.windows.includes(w.id));
        const its = fresh.find((w) => w.app.toLowerCase() === own);
        if (its) return void (p.window = its.id);
        if (Date.now() - t0 > sure) {
          // One that only came to the front, or whose name says nothing about
          // the program, is not ours to close.
          const w = all.find((x) => x.front && x.app.toLowerCase() === own) || fresh[0];
          if (w) return void ([p.window, p.back] = [w.id, "none"]);
        }
        await settle(ms);
      }
      throw new Error("no window yet: it may still be starting");
    },
    async back(p) {
      await ask(CLOSE, { id: p.window });
      for (let i = 0; i < 30; i++) {
        if (!(await this.now(p))) return;
        await settle(100);
      }
      throw new Error("it wants to know something before it closes");
    },
  };
}

/** The computer's sound, off or on: { to: "off" | "on" }. */
export function soundHand(run) {
  const SINK = "@DEFAULT_AUDIO_SINK@";
  const now = async () => (/MUTED/.test(await run("wpctl", ["get-volume", SINK])) ? "off" : "on");
  const set = (to) => run("wpctl", ["set-mute", SINK, to === "off" ? "1" : "0"]);
  return { lane: () => "sound", see: now, now, aim: (p) => p.do.to, go: (p) => set(p.do.to), back: (p) => set(p.was) };
}

/**
 * Live radio: { play: "jazz" }, or { do: "stop" | "next" | "resume" }. What
 * was on comes back with Undo; Klangy keeps its own list and is asked by
 * doing.mjs, not here.
 */
export function radioHand(radio) {
  const now = async () => {
    const s = radio.status();
    return s.playing ? s.name : null;
  };
  const NONE = { stop: "nothing of mine is playing", next: "nothing was playing", resume: "nothing was playing" };
  return {
    lane: () => "music",
    async see(p) {
      const s = radio.status();
      if (p.do.do && !s.playing && !(p.do.do !== "stop" && s.last)) throw new Error(NONE[p.do.do]);
      return { on: s.playing, queue: [...radio.queue], last: radio.last };
    },
    now,
    async go(p) {
      const r = p.do.play !== undefined ? await radio.play(p.do.play) : p.do.more ? await radio.more(p.do.more) : await radio[p.do.do]();
      if (r.none) throw new Error(r.none);
      p.said = r.line ?? (r.playing ? radio.line : undefined);
      if (r.elsewhere) p.back = "none"; // a window of theirs is open: that is not taken back
    },
    async back(p) {
      radio.stop();
      [radio.queue, radio.last] = [[...p.was.queue], p.was.last];
      if (p.was.on && (await radio.resume()).none) throw new Error("that station is silent now");
    },
  };
}
