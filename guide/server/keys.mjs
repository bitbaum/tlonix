// The keys: which there are (keys.json), which each one is now (a person may
// have changed it in System Settings), and what Virgil's own ones open.

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, menuApps } from "./open.mjs";

export const KEYS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../keys.json"), "utf8"));
const all = KEYS.groups.flatMap((g) => g.keys);

/** The name KWin and System Settings know one of ours by. */
const known = (k) => (k.open ? ["kwin", `Tlonix (${k.open})`] : k.is);

/** What the KWin script registers. */
export const ours = () => all.filter((k) => k.open).map((k) => ({ id: k.open, name: known(k)[1], text: k.open === "keys" ? "Virgil: show the keys" : `Tlonix: ${k.does}`, key: k.key }));

/** kglobalshortcutsrc: "[section][sub]" and "name=now,default,label". The key it has now, "" for none, undefined when it is not there. */
export function keyNow(text, path) {
  const section = path.slice(0, -1).map((p) => `[${p}]`).join("");
  let inside = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("[")) inside = line.trim() === section;
    else if (inside && line.startsWith(`${path.at(-1)}=`)) {
      const now = line.slice(path.at(-1).length + 1).split(",")[0].split("\\t")[0];
      return now === "none" ? "" : now;
    }
  }
  return undefined;
}

export async function keysNow({ file = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "kglobalshortcutsrc"), chosen = {} } = {}) {
  const text = await readFile(file, "utf8").catch(() => "");
  return KEYS.groups.map((g) => ({
    name: g.name,
    keys: g.keys.map((k) => ({ does: k.does, key: keyNow(text, known(k)) ?? chosen[known(k).at(-1)] ?? k.key })).filter((k) => k.key),
  }));
}

const ask = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 4000 }, (e, out) => resolve(e ? "" : String(out).trim())));

/** Open what a key is for: the person's own browser, the terminal that is here. */
export async function openKey(id, { apps = menuApps, start, query = ask } = {}) {
  if (id === "music") return launch("tlonix-music", [], start);
  const want = {
    terminal: ["tlonix-terminal.desktop", "org.kde.konsole.desktop", "kitty.desktop"],
    browser: [await (id === "browser" ? query("xdg-settings", ["get", "default-web-browser"]) : "")],
  }[id];
  if (!want) throw new Error(`no key opens "${id}"`);
  const list = await apps();
  const app = want.map((f) => f && list.find((a) => basename(a.file) === f)).find(Boolean);
  if (!app) throw new Error(id === "browser" ? "No browser is set as the default." : `There is no app for ${id} here.`);
  return launch("kioclient", ["exec", app.file], start);
}

/**
 * One key that is both: held, it is let go when the person is done; tapped, it
 * is tapped again. A held key repeats, and each repeat looks like a press, so
 * a press counts once until the key was let go (or, should the desktop never
 * say so, until it has been quiet for a second).
 */
export class HoldOrTap {
  constructor({ press, release, now = Date.now, hold = 500 }) {
    Object.assign(this, { press, release, now, hold, down: false, first: 0, last: 0 });
  }
  pressed() {
    const t = this.now();
    const repeat = this.down && t - this.last < 1000;
    this.last = t;
    if (repeat) return;
    this.down = true;
    this.first = t;
    this.press();
  }
  released() {
    if (!this.down) return;
    this.down = false;
    if (this.now() - this.first >= this.hold) this.release();
  }
}
