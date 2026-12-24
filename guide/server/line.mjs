// The line: what is said stands on the screen while it is said, and turns gold
// once it is so. Its program (shell/line.py) only draws; what it shows is
// decided here, one JSON line for each change.

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { Recording, wav } from "./listen.mjs";

// Below this nobody spoke; a recogniser given silence invents words.
const SILENCE = 0.004;
const AGAIN = 300; // ms of new sound before what was said is read again
const TOO_SLOW = 1200; // a computer that needs longer reads once, at the end
/** Long enough to read, never in the way. */
export const stays = (text) => Math.min(1600 + 60 * text.length, 7000);
const cap = (t) => (t.length > 220 ? `${t.slice(0, t.lastIndexOf(" ", 220))} …` : t);

/** The program that draws. Started once; started again, should it end. */
export function linePicture(cmd, { cancel = () => {}, log = () => {} } = {}) {
  let p = null;
  const start = () => {
    p = spawn(cmd, [], { stdio: ["pipe", "pipe", "inherit"] });
    const mine = p;
    p.stdin.on("error", () => {});
    p.on("error", (e) => (log(`the line: ${e.message}`), mine === p && (p = null)));
    p.on("exit", (code) => (log(`the line ended (${code})`), mine === p && (p = null)));
    createInterface({ input: p.stdout }).on("line", (l) => l === "cancel" && cancel());
  };
  return {
    start: () => p ?? start(),
    draw(what) {
      if (!p) start();
      p.stdin.write(JSON.stringify(what) + "\n");
    },
    stop: () => p?.kill(),
  };
}

export class Line {
  /**
   * draw(what)      shows it
   * hear(sound)     sound to words
   * take(words, o)  words to { text, done, page, get, print, rest } (takes.mjs)
   * begin()         a new take: { along(words, o) → letters that are so, drop() }, or null
   * hand(words)     what needs the window goes there
   * along()         whether the ears can read along while somebody speaks
   * hush            what else plays goes down, and comes back (hush.mjs)
   * front()         the window in front when the key went down
   */
  constructor({ draw, hear, take, hand, front = async () => null, warm = () => {}, along = () => false, begin = () => null, hush = { down() {}, up() {} }, log = () => {}, record = (o) => new Recording(o) }) {
    Object.assign(this, { draw, hear, take, hand, front, warm, along, begin, hush, log, record });
    this.rec = null;
    this.no = 0; // counts the takes: a late answer never draws over a newer one
  }

  /** The key went down. While a tapped take is open, that means "I am done". */
  press() {
    if (this.rec) return void this.finish();
    clearTimeout(this.leaving);
    const no = ++this.no;
    this.warm();
    this.rec = this.record({ level: (l) => this.draw({ level: Math.min(1, l * 8) }), ended: () => void this.finish() });
    this.draw({ show: true, words: "", tone: "wait", note: "", level: 0, so: 0, hold: false });
    // A tap is over before this, and a short dip would be worse than none.
    this.lower = setTimeout(() => this.rec && no === this.no && this.hush.down(), 350);
    this.early = this.along() ? this.begin() : null;
    this.reading = null; // the one at work: waited for at the end
    if (this.along()) void this.follow(no, this.early);
    this.where = Promise.resolve(this.front()).catch(() => null);
    // The keyboard is held only while the key is, or its repeats would be
    // typed into the program in front. Never over a full screen: a film would
    // fall behind the bar.
    void this.where.then((w) => this.rec && no === this.no && !this.rec.tapped && !w?.full && this.draw({ hold: true }));
  }
  /** Only tapped: the take ends when the talking does. */
  tap() {
    if (!this.rec) return;
    this.rec.tapped = true;
    this.draw({ hold: false, note: "Stop talking when you are done." });
  }
  release() {
    void this.finish();
  }
  /** Esc: thrown away unheard. */
  cancel() {
    this.rec?.stop();
    this.rec = null;
    this.louder();
    this.no++;
    this.draw({ show: false, hold: false });
    // Only after a reading that is still at work, or it would be done after this.
    const { early, reading } = this;
    this.early = null;
    void Promise.resolve(reading).then(() => early?.drop()).catch((e) => this.log(`the line: ${e.message}`));
  }

  /** The words while they are being said: only shown, and may still change. */
  async follow(no, early) {
    const mine = () => this.rec && no === this.no;
    let read = 0;
    let slow = 0;
    let first = true;
    while (mine() && slow < 2) {
      await new Promise((r) => setTimeout(r, 100));
      if (!mine() || this.rec.loudest < SILENCE * 3) continue;
      const sound = this.rec.soFar();
      if (sound.length - read < AGAIN * 32) continue;
      read = sound.length;
      const t = Date.now();
      this.reading = this.step(sound, mine, early);
      await this.reading;
      // The first reading also wakes the ears: that one does not count.
      if (Date.now() - t > TOO_SLOW && !first) slow++;
      first = false;
    }
  }

  async step(sound, mine, early) {
    const words = await this.hear(wav(sound)).catch(() => "");
    if (mine() && words) {
      this.draw({ words: cap(words), tone: "grey" });
      const so = (await early?.along(words, { front: (await this.where) ?? undefined }).catch((e) => void this.log(`the line: ${e.message}`))) ?? 0;
      if (mine()) this.draw({ so });
    }
  }

  louder() {
    clearTimeout(this.lower);
    this.hush.up();
  }

  async finish() {
    const { rec, no } = this;
    if (!rec) return;
    this.rec = null;
    const sound = rec.stop();
    this.louder();
    this.draw({ hold: false, level: 0, note: "" });
    const end = (words, tone, note = "") => {
      if (no !== this.no) return;
      this.draw({ words: cap(words), tone, note, thinking: false });
      this.leaving = setTimeout(() => this.draw({ show: false }), stays(words + note));
      this.leaving.unref?.();
    };
    if (rec.error || !sound.length) return end("No microphone gives any sound.", "white");
    if (rec.loudest < SILENCE) return end("I heard nothing.", "white");
    this.draw({ thinking: true });
    const { early } = this;
    this.early = null;
    let words;
    try {
      await this.reading;
      words = (await this.hear(wav(sound))).trim();
      if (!words) {
        await early?.drop();
        return end("I heard nothing.", "white");
      }
      if (no === this.no) this.draw({ words: cap(words), tone: "white", so: 0 });
      const r = await this.take(words, { front: (await this.where) ?? undefined, take: early?.take });
      const rest = r.rest || (r.page || r.get || r.print ? words : "");
      if (r.text) end(words, r.done ? "gold" : "white", r.text);
      else if (rest) end(words, "white");
      else end(words, "white", "I do not know that one yet.");
      if (rest) await this.hand(rest);
    } catch (e) {
      if (!words) await early?.drop().catch(() => {});
      this.log(`the line: ${e.message}`);
      // Only sentences meant for people carry a status (speech.mjs).
      end(words || (e.status ? e.message : "I could not read that. Say it again."), "white", words ? "That did not work." : "");
    }
  }
}
