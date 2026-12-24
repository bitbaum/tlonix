// What Virgil did, and the way back. One record for everything: a setting, a
// timer, a window, a program, later a whole profile.
//
// An act is written down BEFORE it happens, with what was there ("was"). Then
// it is done, read back from the computer, and written down again with what is
// there now. So nothing is ever called done that was not seen to be so, and an
// act cut off by a crash is compared with the computer at the next start.
//
// A "hand" does one kind of thing:
//   see(part)          what is there now, all that is needed to put it back
//   go(part)           do it
//   now(part)          a small value to compare: is it so?
//   back(part)         put "was" back exactly (left out: there is no way back)
//   aim(part)          the value now() should give afterwards, when it is known
//   close(part, is, aim)  near enough, where the computer has steps of its own
//   lane(part)         acts in one lane wait for each other
//
// Undo is always the newest thing, of any kind. What the person changed by
// hand since then stays as it is, and is named.

import { randomBytes } from "node:crypto";
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const KEEP = 400; // acts remembered

/** The record as a file: one line for each word about an act, the last one counts. */
export function fileStore(path) {
  return {
    async load() {
      const text = await readFile(path, "utf8").catch((e) => (e.code === "ENOENT" ? "" : Promise.reject(e)));
      const acts = new Map();
      let lines = 0;
      for (const l of text.split("\n")) {
        if (!l) continue;
        lines++;
        try {
          const a = JSON.parse(l);
          acts.set(a.id, a);
        } catch {
          // The last line, cut off with the power.
        }
      }
      if (text && !text.endsWith("\n")) await appendFile(path, "\n"); // or the next line would be lost with it
      const list = [...acts.values()].slice(-KEEP);
      if (lines > KEEP * 5) {
        await this.rewrite(list);
      }
      return list;
    },
    async rewrite(list) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.new`, list.map((a) => JSON.stringify(a) + "\n").join(""), { mode: 0o600 });
      await rename(`${path}.new`, path);
    },
    async write(act) {
      await mkdir(dirname(path), { recursive: true });
      await appendFile(path, JSON.stringify(act) + "\n", { mode: 0o600 });
    },
  };
}

export class Acts {
  constructor({ hands, store, now = Date.now, changed = () => {}, log = () => {} }) {
    this.hands = hands;
    this.store = store;
    this.clock = now;
    this.changed = changed;
    this.log = log;
    this.list = [];
    this.lanes = new Map();
    this.busy = new Set(); // acts under way
    this.going = Promise.resolve(); // the undo under way
    this.writing = Promise.resolve();
  }

  hand(part) {
    const h = this.hands[part.hand];
    if (!h) throw new Error(`no hand "${part.hand}"`);
    return h;
  }

  /** Is it so? What the computer says now, against what was wanted. */
  so(p, is, aim = this.hand(p).aim?.(p)) {
    return aim === undefined || same(is, aim) || Boolean(this.hand(p).close?.(p, is, aim));
  }

  sealed(act) {
    const line = structuredClone(act);
    for (const p of line.parts) this.hands[p.hand]?.seal?.(p);
    return line;
  }
  /** The file anew, without what stood in it before. */
  rewrite() {
    const w = this.writing.then(() => this.store.rewrite?.(this.list.map((a) => this.sealed(a))));
    this.writing = w.catch((e) => this.log(`the record was not written anew: ${e.message}`));
    return this.writing;
  }
  /** Everything one hand did is forgotten but its name: there is no way back any more. */
  forget(hand) {
    for (const a of this.list) for (const p of a.parts) if (p.hand === hand) [p.back, p.do.undo, p.do.args] = ["none", undefined, { title: p.do.args?.title }];
    return this.rewrite();
  }
  write(act) {
    const line = this.sealed(act);
    const w = this.writing.then(() => this.store.write(line));
    this.writing = w.catch(() => {});
    return w;
  }

  /** At the start: the record, and what a crash cut off compared with the computer. */
  async open() {
    this.list = await this.store.load();
    for (const act of this.list) {
      let mended = false;
      for (const p of act.parts) {
        if (p.state !== "doing" && p.state !== "undoing") continue;
        mended = true;
        try {
          const is = await this.hand(p).now(p);
          if (p.state === "undoing") p.state = same(is, p.from) ? "back" : same(is, p.now) ? "done" : "left";
          else if (p.from === undefined) p.state = "never";
          else {
            if (same(is, p.from)) p.state = same(is, this.hand(p).aim?.(p)) ? "same" : "never";
            else if (this.so(p, is)) [p.state, p.now] = ["done", is];
            else p.state = "left";
          }
        } catch (e) {
          [p.state, p.error] = ["failed", e.message];
        }
      }
      if (mended) await this.write(act);
    }
    return this;
  }

  /**
   * Do something and write it down. parts: [{ hand, do }]. Parts in different
   * lanes go at the same time; one that fails is put back and does not sink
   * the others.
   */
  async do({ take = null, text = "", how = "typed", by = "words", parts }) {
    await this.going;
    const act = { id: randomBytes(4).toString("hex"), take, at: this.clock(), text, how, by, parts: parts.map((p) => ({ hand: p.hand, do: p.do, state: "waiting" })) };
    for (const p of act.parts) this.hand(p);
    this.list.push(act);
    if (this.list.length > KEEP) this.list.shift();
    const all = Promise.all(act.parts.map((p) => this.inLane(this.hand(p).lane?.(p) ?? p.hand, () => this.part(act, p))));
    this.busy.add(all);
    try {
      await all;
    } finally {
      this.busy.delete(all);
    }
    this.changed(act);
    return act;
  }

  inLane(lane, work) {
    const next = (this.lanes.get(lane) ?? Promise.resolve()).then(work);
    const quiet = next.catch(() => {});
    this.lanes.set(lane, quiet);
    quiet.then(() => this.lanes.get(lane) === quiet && this.lanes.delete(lane));
    return next;
  }

  async part(act, p) {
    const h = this.hand(p);
    try {
      p.was = await h.see(p);
      p.from = await h.now(p);
      p.back ??= h.back ? "now" : "none"; // (or the hand said so while looking)
      p.state = "doing";
      await this.write(act);
      await h.go(p);
      p.now = await h.now(p);
      if (!this.so(p, p.now)) throw new Error("it did not change");
      p.state = h.aim && same(p.now, p.from) ? "same" : "done";
    } catch (e) {
      // Half done is worse than not done: back to what was there.
      if (p.state === "doing" && p.back === "now" && !same(await h.now(p).catch(() => p.from), p.from)) await h.back(p).catch((x) => this.log(`could not put ${p.hand} back: ${x.message}`));
      [p.state, p.error] = ["failed", e.message];
    }
    await this.write(act);
  }

  /** What can be taken back next: the newest act that changed something. */
  newest(before = null) {
    const end = before ? this.list.indexOf(before) : this.list.length;
    for (let i = end - 1; i >= 0; i--) if (this.list[i].parts.some((p) => p.state === "done")) return this.list[i];
    return null;
  }

  /**
   * Take the newest thing back. Returns { act, left } (left: parts the person
   * has changed since, which stay), { cannot, before } when it has no way back
   * (it says so, and does not quietly take an older one), or {} when there is
   * nothing.
   *   take   everything said in that take instead ("all of it")
   *   id     this act, from the list of changes
   */
  undo({ take, id } = {}) {
    const run = this.going.then(async () => {
      await Promise.all([...this.busy].map((b) => b.catch(() => {})));
      if (take) {
        const acts = this.list.filter((a) => a.take === take && a.parts.some((p) => p.state === "done")).reverse();
        const out = { acts: [], left: [], cannot: [] };
        for (const a of acts) {
          const r = await this.takeBack(a);
          if (r.cannot) out.cannot.push(a);
          else out.acts.push(a), out.left.push(...r.left);
        }
        return out;
      }
      const act = id ? this.list.find((a) => a.id === id && a.parts.some((p) => p.state === "done")) : this.newest();
      return act ? this.takeBack(act) : {};
    });
    this.going = run.catch(() => {});
    return run;
  }

  async takeBack(act) {
    const parts = act.parts.filter((p) => p.state === "done").reverse();
    if (parts.every((p) => p.back !== "now")) return { cannot: act, before: this.newest(act) };
    const left = [];
    for (const p of parts) {
      if (p.back !== "now") {
        left.push(p);
        continue;
      }
      const h = this.hand(p);
      try {
        if (!same(await h.now(p), p.now)) {
          p.state = "left";
          left.push(p);
        } else {
          p.state = "undoing";
          await this.write(act);
          await h.back(p);
          p.state = "back";
        }
      } catch (e) {
        [p.state, p.error] = ["failed", e.message];
        left.push(p);
      }
      await this.write(act);
    }
    if (act.parts.some((p) => this.hands[p.hand]?.seal)) await this.rewrite();
    this.changed(act);
    return { act, left };
  }

  /** "There is no way back" was said: from now on Undo means the one before. */
  async letGo(act) {
    for (const p of act.parts) if (p.state === "done") p.state = "left";
    await this.write(act);
  }

  recent(n = 8) {
    return this.list.filter((a) => a.parts.some((p) => p.state === "done")).slice(-n).reverse();
  }
}
