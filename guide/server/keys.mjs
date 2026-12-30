// The keys: which there are (one list), which each one is now (a person may
// have changed it in System Settings), and what Virgil's own ones open.

import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, menuApps } from "./open.mjs";

// One list for all of Tlonix: distro/keys/scheme.json. On Tlonix it comes with
// the machine's own changes to it (tlonix.keys); in the package it is copied
// beside the server; in the repository it is where it is.
const here = dirname(fileURLToPath(import.meta.url));
const listed = [process.env.TLONIX_KEYS_JSON, join(here, "../keys.json"), join(here, "../../distro/keys/scheme.json")].find((f) => f && existsSync(f));
export const KEYS = JSON.parse(readFileSync(listed, "utf8"));
const actions = Object.entries(KEYS.actions);

/**
 * Who holds the keys: { virgil, apps }, true for those that are Plasma's own
 * shortcuts already. A Tlonix computer whose Virgil comes from Home Manager has
 * the apps' keys and not his; two of us asking for one key would leave it to chance.
 */
export const heldBySystem = (env = process.env, system = "/run/current-system/sw/share/tlonix/keys.json") => {
  const virgil = env.TLONIX_GUIDE_SHORTCUTS === "declarative";
  return { virgil, apps: virgil || existsSync(system) };
};

/** Where Plasma keeps an action's key: Tlonix gives it a desktop file, else Virgil's KWin script registers it. */
export function known(id, a, held) {
  if (a.kwin) return ["kwin", a.kwin];
  if ((id === "virgil" ? held.virgil : held.apps) || id === "world") return ["services", `${a.desktop}.desktop`, "_launch"];
  return ["kwin", id === "virgil" ? "Tlonix Guide" : `Tlonix (${id})`];
}

/** What the KWin script registers besides Virgil's own two. On Tlonix: nothing. The sky brings the World's key itself. */
export const ours = (held) =>
  held.apps ? [] : actions.filter(([id, a]) => a.key && !a.only && !["virgil", "virgilSpeak", "world"].includes(id)).map(([id, a]) => ({ id, name: known(id, a, held)[1], text: id === "sheet" ? "Virgil: show the keys" : `Tlonix: ${a.does}`, key: a.key }));

/** kglobalshortcutsrc: "[section][sub]" and "name=now,default,label". The key it has now, "" for none, undefined when it is not there. */
export function keyNow(text, path, listed) {
  const section = path.slice(0, -1).map((p) => `[${p}]`).join("");
  let inside = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("[")) inside = line.trim() === section;
    else if (inside && line.startsWith(`${path.at(-1)}=`)) {
      // Several keys for one thing: the one we list, if it is still among them.
      const several = line.slice(path.at(-1).length + 1).split(",")[0].split("\\t");
      const now = several.includes(listed) ? listed : several[0];
      if (now === "none") return "";
      // "Meta+Ctrl+1…4" is kept as one key for each number; the first speaks for them.
      const number = listed?.match(/1(…\d)$/);
      return number && now.endsWith("+1") ? now + number[1] : now;
    }
  }
  return undefined;
}

export async function keysNow({ file = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "kglobalshortcutsrc"), chosen = {}, held = { virgil: false, apps: false } } = {}) {
  const text = await readFile(file, "utf8").catch(() => "");
  const here = (k) => held.apps || !k.only; // the tiles, and what KWin does for us, are Tlonix's own
  const rows = [
    ...actions.filter(([, a]) => here(a)).map(([id, a]) => ({ group: a.group, does: a.does, key: a.key && (keyNow(text, known(id, a, held), a.key) ?? chosen[id] ?? a.key) })),
    ...KEYS.kept.filter(here).map((k) => ({ group: k.group, does: k.does, key: (k.is && keyNow(text, k.is, k.key)) ?? k.key })),
  ].filter((r) => r.key);
  return [...new Set(rows.map((r) => r.group))].map((name) => ({ name, keys: rows.filter((r) => r.group === name).map(({ does, key }) => ({ does, key })) }));
}

const ask = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 4000 }, (e, out) => resolve(e ? "" : String(out).trim())));

/** Open what a key is for: the person's own browser, the terminal that is here. */
export async function openKey(id, { apps = menuApps, start, query = ask } = {}) {
  if (id === "music") return launch("tlonix-music", [], start);
  const want = {
    files: ["org.kde.dolphin.desktop"],
    settings: ["systemsettings.desktop"],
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
  constructor({ press, release, tap = () => {}, now = Date.now, hold = 500 }) {
    Object.assign(this, { press, release, tap, now, hold, down: false, first: 0, last: 0 });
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
    else this.tap();
  }
}
