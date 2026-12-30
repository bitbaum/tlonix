// The line: what is said stands on the screen while it is said, and turns gold
// once it is so. Its program (shell/line.py) only draws; what it shows is
// decided here, one JSON line for each change.

import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { Recording, wav } from "./listen.mjs";
import { farewell } from "./talk.mjs";

// Below this nobody spoke; a recogniser given silence invents words.
const SILENCE = 0.004;
const AGAIN = 300; // ms of new sound before what was said is read again
const TOO_SLOW = 1200; // a computer that needs longer reads once, at the end
/** Long enough to read, never in the way. */
export const stays = (text) => Math.min(1600 + 60 * text.length, 7000);
const cap = (t, most = 220) => (t.length > most ? `${t.slice(0, t.lastIndexOf(" ", most))} …` : t);
/** The longest answer that is read on the line. A longer one is shown in the window. */
export const SHORT = 420;
const PATIENCE = 30_000; // nobody says anything: the microphone closes
const LONGEST_TALK = 30 * 60_000; // whatever is heard: it is not left open for hours
const NOT_FOR_HIM = 3; // so many times in a row nothing that was meant for him: a film, other people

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

/**
 * Held, the key is one wish: it ends when the key is let go. Tapped, it is a
 * conversation: he answers and listens again, until "that is all", the key,
 * or a while without a word.
 */
export class Line {
  /**
   * draw(what)      shows it
   * hear(sound)     sound to words
   * take(words, o)  words to { text, done, page, get, print, rest } (takes.mjs)
   * begin()         a new take: { along(words, o) → letters that are so, drop() }, or null
   * hand(words)     what needs the window goes there
   * ask(words, step)  in a conversation: a model answers { text, … }; step(line) tells what it is doing
   * quit()          that answer is not wanted any more
   * talk(on)        a conversation begins, or is over
   * along()         whether the ears can read along while somebody speaks
   * hush            what else plays goes down, and comes back (hush.mjs)
   * front()         the window in front when the key went down
   */
  constructor({ draw, hear, take, hand, front = async () => null, warm = () => {}, along = () => false, begin = () => null, hush = { down() {}, up() {} }, log = () => {}, record = (o) => new Recording(o), ask = null, quit = () => {}, talk = () => {}, now = Date.now }) {
    Object.assign(this, { draw, hear, take, hand, front, warm, along, begin, hush, log, record, ask, quit, onTalk: talk, now });
    this.rec = null;
    this.talk = null; // the conversation: { since, odd, last }
    this.no = 0; // counts the takes: a late answer never draws over a newer one
  }

  /** The key went down. In a conversation that means "I am done". */
  press() {
    if (this.talk) {
      this.talk.last = true;
      if (this.rec && (this.rec.spoke || this.acted)) return void this.finish();
      return void this.over();
    }
    if (this.rec) return void this.finish();
    this.draw({ show: true, words: "", tone: "wait", note: "", level: 0, so: 0, hold: false });
    this.listen();
  }

  listen() {
    clearTimeout(this.leaving);
    const no = ++this.no;
    this.warm();
    let answered = Boolean(this.talk); // what he said last stands there until somebody speaks
    const rec = this.record({
      level: (l) => {
        if (answered && rec.spoke) {
          answered = false;
          clearTimeout(this.leaving);
          this.draw({ words: "", note: "", tone: "wait", so: 0 });
        }
        this.draw({ level: Math.min(1, l * 8) });
      },
      ended: () => void this.finish(),
      patience: this.talk ? PATIENCE : 0,
    });
    this.rec = rec;
    if (this.talk) rec.tapped = true;
    // A tap is over before this, and a short dip would be worse than none.
    this.lower = setTimeout(() => this.rec && no === this.no && this.hush.down(), 350);
    this.early = this.along() ? this.begin() : null;
    this.acted = false; // something of this take is done already
    this.reading = null; // the one at work: waited for at the end
    if (this.along()) void this.follow(no, this.early);
    this.where = Promise.resolve(this.front()).catch(() => null);
    // The keyboard is held only while the key is, or its repeats would be
    // typed into the program in front. Never over a full screen: a film would
    // fall behind the bar.
    void this.where.then((w) => this.rec && no === this.no && !this.rec.tapped && !w?.full && this.draw({ hold: true }));
  }
  /** Only tapped: a conversation. Each take ends when the talking does. */
  tap() {
    if (!this.rec || this.talk) return;
    this.rec.tapped = true;
    this.rec.wait?.(PATIENCE);
    this.talk = { since: this.now(), odd: 0, last: false };
    this.onTalk(true);
    this.draw({ hold: false, note: "I am listening. Say “that is all” when you are done." });
  }
  release() {
    void this.finish();
  }
  /** The conversation ends here; an answer that is still coming is stopped. */
  over(stay = 0) {
    this.rec?.stop();
    this.rec = null;
    this.no++;
    if (this.asking) this.quit();
    if (this.talk) this.onTalk(false);
    this.talk = null;
    this.louder();
    clearTimeout(this.leaving);
    this.draw({ hold: false, level: 0, thinking: false });
    this.leaving = setTimeout(() => this.draw({ show: false }), stay);
    this.leaving.unref?.();
    this.forget();
  }
  /** What the open sentence began to do goes back. Only after a reading that
   *  is still at work, or it would be done after this. */
  forget() {
    const { early, reading } = this;
    this.early = null;
    if (early) void Promise.resolve(reading).then(() => early.drop()).catch((e) => this.log(`the line: ${e.message}`));
  }
  /** Esc: thrown away unheard. */
  cancel() {
    if (this.asking) this.quit();
    if (this.talk) this.onTalk(false);
    this.talk = null;
    this.rec?.stop();
    this.rec = null;
    this.louder();
    this.no++;
    this.draw({ show: false, hold: false });
    this.forget();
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
      if (so) this.acted = true;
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
    const { talk } = this;
    const spoke = rec.spoke || this.acted;
    const sound = rec.stop();
    if (!talk) this.louder();
    // Nobody said anything more: over, without a word about it.
    if (talk && !spoke && !rec.error && sound.length) return this.over();
    this.draw({ hold: false, level: 0, note: "" });
    const end = (words, tone, note = "") => {
      if (no !== this.no) return;
      this.draw({ words: cap(words), tone, note: cap(note, SHORT), thinking: false });
      if (this.talk) return this.again(stays(words + note));
      this.leaving = setTimeout(() => this.draw({ show: false }), stays(words + note));
      this.leaving.unref?.();
    };
    if (rec.error || !sound.length) {
      if (talk) talk.last = true;
      return end("No microphone gives any sound.", "white");
    }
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
        if (!talk) return end("I heard nothing.", "white");
        talk.odd++;
        return end("", "wait");
      }
      if (talk) {
        // Ended by the key while the words were being read: they are not acted on.
        if (no !== this.no) return void (await early?.drop());
        const said = farewell(words);
        if (said.over) talk.last = true;
        if (said.over && !said.words) {
          await early?.drop();
          return no === this.no && this.over();
        }
        words = said.words;
      }
      if (no === this.no) this.draw({ words: cap(words), tone: "white", so: 0 });
      // The key ended the conversation while this was at work: nothing more comes of it.
      const over = () => Boolean(talk) && no !== this.no;
      const r = await this.take(words, { front: (await this.where) ?? undefined, take: early?.take, ...(talk ? { over } : {}) });
      if (over()) return;
      const rest = r.rest || (r.page || r.get || r.print ? words : "");
      if (talk) return await this.answer(words, r, rest, { talk, no, end });
      if (r.tried || r.yes) {
        end(words, "white", r.text || "Keep this? The window asks.");
        return await this.hand("");
      }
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

  /** In a conversation: what was plain is done and told; for the rest a model is asked. */
  async answer(words, r, rest, { talk, no, end }) {
    if (r.text) talk.odd = 0;
    if (r.away) talk.last = true; // locked or asleep: nobody he could see is there
    if (r.page || r.get || r.print || r.tried || r.yes || (rest && !this.ask)) {
      talk.odd = 0;
      end(words, "white", r.text || "I am showing you that in the window.");
      return await this.hand(r.tried || r.yes ? "" : rest);
    }
    if (!rest) return end(words, r.done ? "gold" : "white", r.text || "I do not know that one yet.");
    if (no === this.no) this.draw({ words: cap(words), tone: "white", note: r.text, thinking: true });
    // A long piece of work says that it is still there (line.py forgets us else).
    const alive = setInterval(() => no === this.no && this.draw({ thinking: true }), 20_000);
    this.asking = true;
    let a;
    try {
      a = await this.ask(rest, (doing) => doing && no === this.no && this.draw({ note: doing, thinking: true }));
    } finally {
      this.asking = false;
      clearInterval(alive);
    }
    if (a.aside) {
      // Not said to him: other people, or a film.
      talk.odd++;
      return end("", "wait");
    }
    talk.odd = 0;
    end(words, a.changed ? "gold" : "white", [r.text, a.text].filter(Boolean).join(" ").replace(/\s+/g, " "));
  }

  /** After an answer: the microphone opens again, or this was the end. */
  again(stay) {
    const { talk } = this;
    if (talk.last || talk.odd >= NOT_FOR_HIM || this.now() - talk.since > LONGEST_TALK) return this.over(stay);
    this.listen();
    const { no } = this;
    this.leaving = setTimeout(() => no === this.no && this.draw({ words: "", note: "", tone: "wait", so: 0 }), stay);
    this.leaving.unref?.();
  }
}
