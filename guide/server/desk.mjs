// His own desktop, where he can use a browser with mouse and keyboard while the
// person goes on working: nothing of it is on their screen, their pointer does
// not move, and it makes no sound (shell/desk.py, shell/hands.c).
//
// It runs in a box (bubblewrap): no file of the person's is in it, no program of
// theirs, not their session bus, no sign-in of theirs, and no network but a
// door to the public web (door.mjs). When the service
// ends, however it ends, everything in the box ends with it.

import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Door } from "./door.mjs";

export const WIDTH = 1280;
export const HEIGHT = 800;
const START = 30_000;
const ANSWER = 30_000;
const REST = 5 * 60_000; // unused so long, it goes

const NAMED = { enter: 0xff0d, tab: 0xff09, escape: 0xff1b, backspace: 0xff08, delete: 0xffff, home: 0xff50, end: 0xff57, pageup: 0xff55, pagedown: 0xff56, left: 0xff51, up: 0xff52, right: 0xff53, down: 0xff54, space: 0x20, f5: 0xffc2 };
const HELD = { ctrl: 0xffe3, control: 0xffe3, shift: 0xffe1, alt: 0xffe9 };
const BUTTON = { left: 272, right: 273, middle: 274 };

/** A letter as the desktop knows it (X keysym), of any script. */
const sym = (c) => (c === "\n" ? NAMED.enter : c === "\t" ? NAMED.tab : c.codePointAt(0) < 0x100 ? c.codePointAt(0) : 0x01000000 + c.codePointAt(0));
const inside = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;

/** What a model asks for, as moves of the hands. Throws, in words, when it makes no sense. */
export function moves(a) {
  const at = () => {
    if (!inside(a.x, a.y)) throw new Error(`x and y are a place in the picture: 0 to ${WIDTH - 1}, 0 to ${HEIGHT - 1}`);
    return ["move", Math.round(a.x), Math.round(a.y)];
  };
  switch (a.do) {
    case "click": {
      const b = BUTTON[a.button ?? "left"];
      if (!b) throw new Error("button is left, right or middle");
      const one = [["press", b], ["wait", 40], ["release", b], ["wait", 60]];
      return [at(), ["wait", 60], ...Array(a.twice ? 2 : 1).fill(one).flat()];
    }
    case "type": {
      const text = String(a.text ?? "").normalize("NFC").replace(/\r\n?/g, "\n");
      if (!text) throw new Error("there is no text to type");
      if (text.length > 4000) throw new Error("at most 4000 letters at once");
      return [...text].flatMap((c) => [["keydown", sym(c)], ["keyup", sym(c)], ["wait", 5]]);
    }
    case "press": {
      const keys = String(a.keys ?? "").toLowerCase().split("+").map((k) => k.trim());
      const last = keys.pop();
      const held = keys.map((k) => HELD[k]);
      const key = NAMED[last] ?? ([...last].length === 1 ? sym(last) : undefined);
      if (key === undefined || held.includes(undefined)) throw new Error(`there is no key "${a.keys}"`);
      return [...held.map((k) => ["keydown", k]), ["keydown", key], ["keyup", key], ...held.reverse().map((k) => ["keyup", k])];
    }
    case "scroll":
      return [a.x === undefined ? ["move", WIDTH / 2, HEIGHT / 2] : at(), ["scroll", 0, Math.max(-3000, Math.min(3000, Number(a.by) || 400))], ["wait", 100]];
    default:
      throw new Error("do is click, type, press or scroll");
  }
}

/** The box: what is in it, and nothing else. */
export function box({ bwrap, bus, python, script, kwin, hands, browser, home, door }) {
  return [
    bwrap,
    ["--unshare-all", "--die-with-parent", "--new-session", "--clearenv"],
    ["--ro-bind", "/nix/store", "/nix/store", "--ro-bind", "/etc", "/etc", "--ro-bind-try", "/run/current-system", "/run/current-system"],
    ["--ro-bind-try", "/run/opengl-driver", "/run/opengl-driver", "--bind", door, "/run/door"],
    ["--proc", "/proc", "--dev", "/dev"],
    // KWin draws and takes pictures with a graphics device only; without one it falls over.
    ["--dev-bind-try", "/dev/dri", "/dev/dri", "--ro-bind", "/sys", "/sys", "--ro-bind-try", "/run/udev", "/run/udev"],
    ["--tmpfs", "/tmp", "--perms", "0700", "--tmpfs", "/run/desk", "--bind", home, "/home/virgil"],
    ["--setenv", "HOME", "/home/virgil", "--setenv", "XDG_RUNTIME_DIR", "/run/desk", "--setenv", "PATH", "/run/current-system/sw/bin", "--setenv", "LANG", process.env.LANG || "C.UTF-8", "--setenv", "QT_QPA_PLATFORM", "offscreen"],
    ["--chdir", "/home/virgil", "--"],
    [bus, "--", python, script, kwin, hands, browser, "/home/virgil", WIDTH, HEIGHT],
  ].flat().map(String);
}

export class Desk {
  /**
   * parts      the programs, see box(); without them there is no desktop
   * changed()  he began or stopped working there, or there is a new picture
   */
  constructor({ parts, home, sockets, door = {}, changed = () => {}, log = () => {}, run = spawn, rest = REST }) {
    Object.assign(this, { parts, home, sockets, changed, log, run, rest });
    this.door = new Door({ path: join(sockets, "socks"), log, ...door });
    this.p = null;
    this.picture = null;
    this.turn = Promise.resolve();
  }
  get there() {
    return Boolean(this.parts);
  }
  get on() {
    return Boolean(this.p);
  }

  async start() {
    if (this.p) return;
    if (!this.there) throw new Error("this computer has no desktop for Virgil");
    await mkdir(this.home, { recursive: true, mode: 0o700 });
    await mkdir(this.sockets, { recursive: true, mode: 0o700 });
    await this.door.open();
    const [cmd, ...args] = box({ ...this.parts, home: this.home, door: this.sockets });
    const p = this.run(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    this.p = p;
    this.waits = [];
    let last = "";
    p.stderr.on("data", (d) => ((last = (last + d).slice(-2000)), process.env.TLONIX_DESK_LOUD && process.stderr.write(d)));
    p.stdin.on("error", () => {});
    const over = (why) => {
      for (const w of this.waits.splice(0)) w.no(new Error(why));
      if (this.p !== p) return;
      [this.p, this.picture] = [null, null];
      this.door.close();
      this.changed();
    };
    p.on("error", (e) => over(`his desktop did not start: ${e.message}`));
    p.on("exit", (code) => {
      if (code) this.log(`his desktop ended (${code}): ${last.trim().split("\n").slice(-3).join(" | ")}`);
      over("his desktop was closed");
    });
    createInterface({ input: p.stdout }).on("line", (l) => {
      const w = this.waits.shift();
      try {
        const a = JSON.parse(l);
        a.error ? w?.no(new Error(a.error)) : w?.ok(a);
      } catch {
        w?.no(new Error("his desktop said something strange"));
      }
    });
    await this.answer(START).catch((e) => (this.stop(), Promise.reject(e)));
    this.changed();
  }

  answer(ms = ANSWER) {
    return new Promise((ok, no) => {
      const t = setTimeout(() => {
        no(new Error("his desktop does not answer"));
        this.stop(); // its next answer would be taken for another one's
      }, ms);
      const end = (f) => (x) => (clearTimeout(t), f(x));
      this.waits.push({ ok: end(ok), no: end(no) });
    });
  }
  ask(what) {
    const a = this.answer();
    this.p.stdin.write(JSON.stringify(what) + "\n");
    return a;
  }

  /** One after the other: looks, moves and addresses never cross. Always ends with a fresh picture. */
  work(steps) {
    const work = this.turn.then(async () => {
      clearTimeout(this.idle);
      await this.start();
      for (const s of steps) await this.ask(s);
      const { png, still } = await this.ask({ look: true });
      this.picture = { png, at: Date.now() };
      this.changed();
      this.idle = setTimeout(() => this.stop(), this.rest);
      this.idle.unref?.();
      return { image: { data: png, mimeType: "image/png" }, still };
    });
    this.turn = work.catch(() => {});
    return work;
  }
  open(url) {
    return this.work([{ open: url }]);
  }
  look() {
    return this.work([]);
  }
  async act(list) {
    const all = list.map((a) => ({ do: moves(a) })); // all of it makes sense, or none is done
    return await this.work(all);
  }

  /** At once, also in the middle of something: the whole box goes. */
  stop() {
    clearTimeout(this.idle);
    this.p?.kill("SIGKILL");
  }
}
