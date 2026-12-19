// What is being tried, what was kept, and how to go back.
//
// A change is first a preview: applied live, with an exact snapshot of what
// was there before. Keep writes the values into ONE file in the person's
// flake (setting id -> value) and commits it with a plain message; Undo puts
// the snapshot back. A kept change is undone by a new commit, never by
// rewriting history. Only the settings file is ever added or committed.

import { execFile } from "node:child_process";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { say, sayChange, validate } from "./catalogue.mjs";
import { driverFor } from "./drivers.mjs";

const TRAILER = "Changed-with: Virgil (Tlonix guide)";
const BEFORE = "Virgil-before: ";

function git(dir, args) {
  return new Promise((resolve, reject) => {
    execFile("git", ["-C", dir, ...args], { timeout: 20000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim()));
      else resolve(String(stdout));
    });
  });
}

export function emptySettings() {
  return { about: "Settings kept with Virgil, the Tlonix guide. Applied on every Home Manager activation; edit by hand or by asking.", settings: {}, packages: [] };
}

export class State {
  constructor({ catalogue, flakeDir, settingsPath, events, log = () => {} }) {
    this.cat = catalogue;
    this.flakeDir = flakeDir;
    this.settingsFile = flakeDir && settingsPath ? join(flakeDir, settingsPath) : null;
    this.events = events;
    this.log = log;
    this.pending = new Map(); // id -> { snap, before, value, source }
    this.queue = new Map(); // id -> { running, next }
    this.optionCache = new Map();
  }

  setting(id) {
    const s = this.cat.byId.get(id);
    if (!s) throw new Error(`no setting "${id}"`);
    return s;
  }

  async options(id) {
    const s = this.setting(id);
    if (s.options) return s.options;
    const d = driverFor(s);
    if (!d.options) return [];
    const hit = this.optionCache.get(id);
    if (hit && Date.now() - hit.at < 20_000) return hit.list;
    const list = await d.options(s);
    this.optionCache.set(id, { at: Date.now(), list });
    return list;
  }

  async read(id) {
    const s = this.setting(id);
    if (this.pending.has(id)) return this.pending.get(id).value;
    return await driverFor(s).read(s);
  }

  async check(id, value) {
    const s = this.setting(id);
    const opts = s.optionsFrom ? await this.options(id) : undefined;
    return validate(s, value, opts);
  }

  // Apply the latest value for a setting; values that arrive while one is
  // being applied collapse to the newest, so a dragged slider never queues.
  applyLatest(s, value) {
    const q = this.queue.get(s.id) || { running: null, next: undefined };
    this.queue.set(s.id, q);
    q.next = value;
    if (!q.running) {
      q.running = (async () => {
        try {
          while (q.next !== undefined) {
            const v = q.next;
            q.next = undefined;
            await driverFor(s).apply(s, v);
          }
        } finally {
          q.running = null;
        }
      })();
    }
    return q.running;
  }

  /** Try values live. changes: [{ id, value }]. Returns the pending card. */
  async preview(changes, source = "window") {
    const done = [];
    for (const { id, value } of changes) {
      const s = this.setting(id);
      if (s.level !== "user") throw new Error(`${s.name} changes the system: it is proposed, built and approved, not previewed`);
      const v = await this.check(id, value);
      const d = driverFor(s);
      if (!this.pending.has(id)) {
        const snap = d.snapshot ? await d.snapshot(s) : await d.read(s);
        const before = await d.read(s);
        this.pending.set(id, { snap, before, value: v, source });
      } else this.pending.get(id).value = v;
      await this.applyLatest(s, v);
      done.push(id);
    }
    const card = this.card();
    this.events?.emit("pending", card);
    return card;
  }

  card() {
    const items = [...this.pending.entries()].map(([id, p]) => {
      const s = this.setting(id);
      return { id, name: s.name, from: say(s, p.before), to: say(s, p.value), value: p.value, keep: s.keep !== false, source: p.source };
    });
    return { items, sentence: items.map((i) => `${i.name} ${i.from} → ${i.to}`).join(" · ") };
  }

  /** Put every preview back exactly as it was. */
  async undoPending() {
    const items = [...this.pending.entries()].reverse();
    for (const [id, p] of items) {
      const s = this.setting(id);
      const d = driverFor(s);
      await (this.queue.get(id)?.running ?? null);
      if (d.restore) await d.restore(s, p.snap);
      else await d.apply(s, p.snap);
    }
    const n = this.pending.size;
    this.pending.clear();
    this.events?.emit("pending", this.card());
    return { undone: n };
  }

  async readSettings() {
    if (!this.settingsFile) return emptySettings();
    try {
      const data = JSON.parse(await readFile(this.settingsFile, "utf8"));
      return { ...emptySettings(), ...data, settings: data.settings || {}, packages: data.packages || [] };
    } catch (e) {
      if (e.code === "ENOENT") return emptySettings();
      throw e;
    }
  }

  async writeSettings(data) {
    await mkdir(dirname(this.settingsFile), { recursive: true });
    const tmp = `${this.settingsFile}.tmp-${process.pid}`;
    const sorted = { ...data, settings: Object.fromEntries(Object.entries(data.settings).sort(([a], [b]) => a.localeCompare(b))) };
    await writeFile(tmp, JSON.stringify(sorted, null, 2) + "\n");
    await rename(tmp, this.settingsFile);
  }

  async inGit() {
    if (!this.flakeDir) return false;
    try {
      await git(this.flakeDir, ["rev-parse", "--is-inside-work-tree"]);
      return true;
    } catch {
      return false;
    }
  }

  /** Commit only the settings file, whatever else is staged in the repository. */
  async commit(subject, before) {
    if (!(await this.inGit())) return null;
    const rel = relative(this.flakeDir, this.settingsFile);
    await git(this.flakeDir, ["add", "--", rel]);
    const body = [subject, "", TRAILER, `${BEFORE}${JSON.stringify(before)}`].join("\n");
    await git(this.flakeDir, ["commit", "--no-verify", "-q", "-m", body, "--only", "--", rel]);
    return (await git(this.flakeDir, ["rev-parse", "--short", "HEAD"])).trim();
  }

  /** Write the previews down and commit them. */
  async keep() {
    const items = [...this.pending.entries()].filter(([id]) => this.setting(id).keep !== false);
    const transient = [...this.pending.keys()].filter((id) => this.setting(id).keep === false);
    for (const id of transient) this.pending.delete(id);
    if (!items.length) {
      this.pending.clear();
      this.events?.emit("pending", this.card());
      return { kept: 0 };
    }
    for (const [id] of items) await (this.queue.get(id)?.running ?? null);
    const data = await this.readSettings();
    const before = {};
    const said = [];
    for (const [id, p] of items) {
      const s = this.setting(id);
      before[id] = { live: p.before, file: id in data.settings ? data.settings[id] : null };
      data.settings[id] = p.value;
      said.push(sayChange(s, p.before, p.value));
    }
    let commit = null;
    if (this.settingsFile) {
      await this.writeSettings(data);
      commit = await this.commit(said.join("; "), before).catch((e) => {
        this.log(`commit failed: ${e.message}`);
        return null;
      });
    }
    this.pending.clear();
    this.events?.emit("pending", this.card());
    this.events?.emit("recent", null);
    return { kept: items.length, commit, message: said.join("; ") };
  }

  /** The last kept changes, from git log, in plain words. */
  async recent(n = 8) {
    if (!(await this.inGit())) return [];
    const rel = relative(this.flakeDir, this.settingsFile);
    let out;
    try {
      out = await git(this.flakeDir, ["log", `-n${n * 3}`, "--format=%h%x1f%ct%x1f%B%x1e", "--", rel]);
    } catch {
      return [];
    }
    const list = [];
    for (const rec of out.split("\x1e")) {
      const [hash, time, body] = rec.trim().split("\x1f");
      if (!hash || !body?.includes(TRAILER)) continue;
      const subject = body.split("\n")[0];
      list.push({ commit: hash, at: Number(time) * 1000, text: subject, undoable: body.includes(BEFORE) });
      if (list.length >= n) break;
    }
    return list;
  }

  /** Undo a kept change: put the old values back live and in the file, as a new commit. */
  async undoKept(commit) {
    if (!/^[0-9a-f]{4,40}$/.test(commit)) throw new Error("not a commit");
    const body = await git(this.flakeDir, ["show", "-s", "--format=%B", commit]);
    const line = body.split("\n").find((l) => l.startsWith(BEFORE));
    if (!line || !body.includes(TRAILER)) throw new Error("that change was not made with Virgil");
    const before = JSON.parse(line.slice(BEFORE.length));
    await this.undoPending();
    const data = await this.readSettings();
    const said = [];
    const back = {};
    for (const [id, b] of Object.entries(before)) {
      const s = this.cat.byId.get(id);
      if (!s) continue;
      const now = id in data.settings ? data.settings[id] : await driverFor(s).read(s);
      back[id] = { live: now, file: id in data.settings ? data.settings[id] : null };
      if (b.file === null) delete data.settings[id];
      else data.settings[id] = b.file;
      if (b.live !== null && b.live !== undefined) {
        const v = await this.check(id, b.live);
        await this.applyLatest(s, v);
      }
      said.push(sayChange(s, now, b.live));
    }
    await this.writeSettings(data);
    const msg = `Undo: ${said.join("; ")}`;
    const hash = await this.commit(msg, back);
    this.events?.emit("recent", null);
    return { commit: hash, message: msg };
  }

  /** Make the machine match a settings file (start-up, Home Manager activation). */
  async applyFile(data, { only } = {}) {
    const results = [];
    for (const [id, raw] of Object.entries(data.settings || {})) {
      if (only && !only.includes(id)) continue;
      const s = this.cat.byId.get(id);
      if (!s || s.level !== "user" || s.keep === false) continue;
      try {
        const v = await this.check(id, raw);
        const d = driverFor(s);
        const cur = await d.read(s).catch(() => undefined);
        if (JSON.stringify(cur) === JSON.stringify(v)) {
          results.push({ id, status: "same" });
          continue;
        }
        await d.apply(s, v);
        results.push({ id, status: "applied" });
      } catch (e) {
        results.push({ id, status: "failed", error: e.message });
      }
    }
    return results;
  }
}
