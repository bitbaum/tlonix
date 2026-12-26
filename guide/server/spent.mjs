// What Virgil's models have used: by month and model, and for each World made
// here. Counted from what the companies send back (model/used.mjs), kept in one
// small file on this computer, told to nobody, and shown on the Models page.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { NOTHING, plus } from "./model/used.mjs";

const MONTHS = 13; // this one, and a year back
const month = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const more = (was, used, again = true) => ({ ...plus(was ?? NOTHING, used), answers: (was?.answers ?? 0) + (again ? 1 : 0) });

export class Spent {
  constructor({ file, now = () => new Date() }) {
    Object.assign(this, { file, now, lane: Promise.resolve() });
    this.all = { months: {}, worlds: {}, sketches: null };
  }
  async load() {
    const s = await readFile(this.file, "utf8").then(JSON.parse).catch(() => null);
    if (s?.months && s.worlds) this.all = { sketches: null, ...s };
    return this;
  }
  /**
   * One answer. `worlds`: which were drawn in it, sharing it evenly. What
   * sketches used waits for the World that is made from one of them.
   */
  add(used, { model, worlds = [], sketched = false, from = false } = {}) {
    if (!used) return;
    const { all } = this;
    const at = month(this.now());
    const name = model || "?";
    all.months[at] ??= {};
    all.months[at][name] = more(all.months[at][name], used);
    for (const old of Object.keys(all.months).sort().slice(0, -MONTHS)) delete all.months[old];
    if (sketched) all.sketches = plus(all.sketches, used);
    const n = worlds.length || 1;
    const share = { ...used, in: Math.round(used.in / n), cached: Math.round(used.cached / n), out: Math.round(used.out / n), usd: used.usd === null ? null : used.usd / n };
    for (const id of worlds) {
      if (from && all.sketches) (all.worlds[id] = plus(all.worlds[id] ?? NOTHING, all.sketches)), (all.sketches = null);
      all.worlds[id] = { ...more(all.worlds[id], share), model: name, at: this.now().getTime() };
    }
    return this.save();
  }
  save() {
    const text = JSON.stringify(this.all);
    return (this.lane = this.lane.then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(`${this.file}.new`, text, { mode: 0o600 });
      await rename(`${this.file}.new`, this.file);
    }).catch(() => {}));
  }
  /** For the window: this month and the one before by model, and the World made last. */
  view() {
    const { months, worlds } = this.all;
    const last = Object.entries(worlds).sort(([, a], [, b]) => b.at - a.at)[0];
    return {
      months: Object.keys(months).sort().reverse().slice(0, 2).map((m) => ({ month: m, models: Object.entries(months[m]).map(([model, u]) => ({ model, ...u })).sort((a, b) => b.out - a.out) })),
      world: last ? { id: last[0], ...last[1] } : null,
    };
  }
}
