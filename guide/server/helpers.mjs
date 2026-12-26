// How much of this computer coding helpers may reach: what `tlonix safety`
// says, shown and changed in Virgil's window. The command holds the choice,
// the words and the box (distro/pkgs/agents); nothing of it is known here.
// It does not change what Virgil may do.

import { execFile } from "node:child_process";
import { onPath } from "./webapps.mjs";

const run = (cmd, args) =>
  new Promise((done) => execFile(cmd, args, { timeout: 20_000, maxBuffer: 1 << 20 }, (e, out) => done(String(out ?? ""))));

export class Helpers {
  constructor({ find = onPath, run: r = run, changed = () => {}, log = () => {} } = {}) {
    Object.assign(this, { find, run: r, changed, log });
  }

  async ask(...args) {
    const cli = await this.find("tlonix");
    if (!cli) return { missing: true };
    try {
      const v = JSON.parse(await this.run(cli, ["safety", ...args, "--json"]));
      return v.error || Array.isArray(v.levels) ? v : { missing: true };
    } catch {
      return { missing: true };
    }
  }

  /** What the command says, or { missing } where this Tlonix has none, or { error } in its words. */
  view() {
    return this.ask();
  }

  /** Whether this lets helpers reach more than now, which only the person's own yes may do. */
  async opens(level, folders = []) {
    const v = await this.view();
    const ids = (v.levels ?? []).map((l) => l.id);
    // What holds now is not known: only the strictest is surely no opening.
    if (!ids.length) return level !== "locked" || folders.length > 0;
    if (ids.indexOf(level) < ids.indexOf(v.level)) return true;
    return v.level === "locked" && level === "locked" && folders.some((f) => !v.folders.includes(tidy(f)));
  }

  async set(level, folders = []) {
    const names = folders.map(tidy).filter(Boolean);
    if (!/^[a-z]+$/.test(level)) throw new Error("the level is open, protected or locked");
    if (names.some((f) => f.startsWith("-"))) throw new Error("a folder's name cannot begin with a dash here");
    const v = await this.ask("set", level, ...names);
    if (v.missing) throw new Error(MISSING);
    if (v.error) throw new Error(v.error);
    this.log(`coding helpers: ${v.level}`);
    this.changed(v);
    return v;
  }
}

export const MISSING = "this Tlonix does not have the setting for coding helpers yet; it comes with the next update";

const tidy = (f) => String(f).trim().replace(/^~\//, "").replace(/(?<=.)\/+$/, "");

/** One or two sentences: the level, and who keeps the old one. */
export function inWords(v) {
  if (v.missing) return "This Tlonix does not have the setting for coding helpers yet. It comes with the next update.";
  if (v.error) return v.error;
  if (v.words?.length) return v.words.join(" ");
  const name = v.levels.find((l) => l.id === v.level)?.name ?? v.level;
  const old = v.running ? ` ${v.running === 1 ? "One that is at work already keeps" : `${v.running} that are at work already keep`} the old level until ${v.running === 1 ? "it ends" : "they end"}.` : "";
  const ask = v.level === "locked" && !v.folders?.length ? " Work from Loki does not start until you name the folders it may use." : "";
  return `Coding helpers: ${name}.${old}${ask}`;
}
