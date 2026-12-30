// What is being tried, what was kept, and how to go back.
//
// A change is first a preview: applied live, with an exact snapshot of what
// was there before. Keep writes the values into ONE settings file (setting id
// -> value); Undo puts the snapshot back. Where the file lives:
//
//   in the person's flake (a Home Manager setup with a git checkout): each
//     Keep is a commit with a plain message, undone by a new commit, never by
//     rewriting history; only the settings file is ever added or committed.
//   in the machine's flake (home/settings.json on a template install, once
//     that file is writable by the person): Keep writes it there, so a
//     rebuild of the same files puts the desktop back. Undo writes the
//     earlier values. If the flake file is not writable, the fallback is
//     ~/.config/tlonix/settings.json, applied at every login, with history
//     next to the service's state.

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { say, sayChange, validate } from "./catalogue.mjs";
import { driverFor } from "./drivers.mjs";

const TRAILER = "Changed-with: Virgil (Tlonix guide)";
const BEFORE = "Virgil-before: ";

function git(dir, args, env) {
  return new Promise((resolve, reject) => {
    execFile("git", ["-C", dir, ...args], { timeout: 20000, ...(env ? { env: { ...process.env, ...env } } : {}) }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim()));
      else resolve(String(stdout));
    });
  });
}

export function emptySettings() {
  return { about: "Settings kept with Virgil, the Tlonix guide, applied every time you log in. Edit by hand or by asking.", settings: {}, packages: [] };
}

/** Where a setting writes: settings in one lane are applied one after another. */
export function lane(s) {
  if (s.params?.file) return `file:${s.params.file}`;
  const shared = { theme: "file:kdeglobals", accent: "file:kdeglobals", fonts: "file:kdeglobals", nightWarmth: "file:kwinrc", panel: "plasma", world: "plasma", skyLook: "plasma", stillWallpaper: "plasma" };
  return shared[s.driver] ?? `own:${s.id}`;
}

export class State {
  constructor({ catalogue, flakeDir, settingsPath, settingsFile, historyFile, events, log = () => {} }) {
    this.cat = catalogue;
    // flakeDir stays even when settings live in a file of their own: system
    // changes still build from it, and Keep commits when the file is inside it.
    this.flakeDir = flakeDir || null;
    this.settingsFile =
      settingsFile ||
      (flakeDir && settingsPath && settingsPath !== "user"
        ? settingsPath.startsWith("/")
          ? settingsPath
          : join(flakeDir, settingsPath)
        : null);
    this.historyFile = historyFile || null;
    this.events = events;
    this.log = log;
    this.pending = new Map(); // id -> { snap, before, value, source }
    this.queue = new Map(); // id -> { running, next }
    this.optionCache = new Map();
    this.mood = null; // { id, name, say, level } while a mood is being tried
    this.confirming = new Map(); // id -> { timer, until }: a display change put back unless confirmed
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

  /** Settings this machine does not have (no battery, no second screen), checked every half minute. */
  async missing() {
    if (this.missingCache && Date.now() - this.missingCache.at < 30_000) return this.missingCache.set;
    const set = new Set();
    await Promise.all(
      this.cat.settings.map(async (s) => {
        const d = driverFor(s);
        if (d.available && !(await d.available(s).catch(() => false))) set.add(s.id);
      }),
    );
    this.missingCache = { at: Date.now(), set };
    return set;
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

  /**
   * Try values live. changes: [{ id, value }]. Returns the pending card.
   * Settings that write different places are applied at the same time (a
   * mood is four or five settings); two that write the same file one after
   * the other, so neither undoes the other's write.
   */
  async preview(changes, source = "window") {
    const todo = [];
    let acted = false;
    for (const { id, value } of changes) {
      const s = this.setting(id);
      if (s.level !== "user") throw new Error(`${s.name} changes the system: it is proposed, built and approved, not previewed`);
      const v = await this.check(id, value);
      // Opening something is done, not tried: there is nothing to keep or undo.
      if (s.action) {
        await driverFor(s).apply(s, v);
        acted = true;
      } else todo.push([s, v]);
    }
    if (acted && !todo.length) return this.card();
    await Promise.all(
      todo
        .filter(([s]) => !this.pending.has(s.id))
        .map(async ([s, v]) => {
          const d = driverFor(s);
          const [snap, before] = await Promise.all([d.snapshot ? d.snapshot(s) : d.read(s), d.read(s)]);
          if (!this.pending.has(s.id)) this.pending.set(s.id, { snap, before, value: v, source });
        }),
    );
    const lanes = new Map();
    for (const [s, v] of todo) {
      this.pending.get(s.id).value = v;
      const k = lane(s);
      lanes.set(k, [...(lanes.get(k) || []), [s, v]]);
    }
    // One setting this machine cannot change (no backlight on a desktop) does
    // not sink the rest: it is put back, left out, and named on the card.
    const failed = [];
    await Promise.all([...lanes.values()].map(async (list) => {
      for (const [s, v] of list) {
        try {
          await this.applyLatest(s, v);
        } catch (e) {
          failed.push({ id: s.id, name: s.name, error: e.message });
          await this.putBack([s.id]).catch(() => this.pending.delete(s.id));
        }
      }
    }));
    if (failed.length === todo.length) throw new Error(failed.map((f) => `${f.name}: ${f.error}`).join("; "));
    // A screen setting that may leave the screen black is put back by itself
    // unless the person says to keep it, as every system does.
    for (const [s] of todo) if (s.confirm && this.pending.has(s.id)) this.awaitConfirm(s);
    const card = { ...this.card(), ...(failed.length ? { failed } : {}) };
    this.events?.emit("pending", card);
    return card;
  }

  awaitConfirm(s) {
    clearTimeout(this.confirming.get(s.id)?.timer);
    const until = Date.now() + s.confirm * 1000;
    const timer = setTimeout(async () => {
      this.confirming.delete(s.id);
      await this.putBack([s.id]).catch((e) => this.log(`could not put ${s.name} back: ${e.message}`));
      this.events?.emit("pending", { ...this.card(), reverted: [s.name] });
    }, s.confirm * 1000);
    timer.unref?.();
    this.confirming.set(s.id, { timer, until });
  }

  /** "Keep this display setup": the screen changes stay. */
  async confirm() {
    const n = this.confirming.size;
    for (const { timer } of this.confirming.values()) clearTimeout(timer);
    this.confirming.clear();
    const r = await this.keep();
    return { ...r, confirmed: n };
  }

  card() {
    const items = [...this.pending.entries()].map(([id, p]) => {
      const s = this.setting(id);
      const c = this.confirming.get(id);
      return { id, name: s.name, from: say(s, p.before), to: say(s, p.value), value: p.value, keep: s.keep !== false, source: p.source, ...(s.after ? { after: s.after } : {}), ...(c ? { confirmUntil: c.until } : {}) };
    });
    if (!items.length) this.mood = null;
    return { items, sentence: items.map((i) => `${i.name} ${i.from} → ${i.to}`).join(" · "), mood: this.mood };
  }

  /** Put some previews back exactly as they were, and forget them. */
  async putBack(ids) {
    for (const id of ids) {
      const p = this.pending.get(id);
      if (!p) continue;
      const s = this.setting(id);
      const d = driverFor(s);
      await (this.queue.get(id)?.running ?? null);
      if (d.restore) await d.restore(s, p.snap);
      else await d.apply(s, p.snap);
      this.pending.delete(id);
      clearTimeout(this.confirming.get(id)?.timer);
      this.confirming.delete(id);
    }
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
    this.mood = null;
    for (const { timer } of this.confirming.values()) clearTimeout(timer);
    this.confirming.clear();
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

  serialise(data) {
    const sorted = { ...data, settings: Object.fromEntries(Object.entries(data.settings || {}).sort(([a], [b]) => a.localeCompare(b))) };
    return JSON.stringify(sorted, null, 2) + "\n";
  }

  async writeSettings(data) {
    await mkdir(dirname(this.settingsFile), { recursive: true });
    const tmp = `${this.settingsFile}.tmp-${process.pid}`;
    await writeFile(tmp, this.serialise(data));
    await rename(tmp, this.settingsFile);
  }

  /** Change the settings file, one after another: two changes at once would lose one. */
  edit(change) {
    const next = (this.editing ?? Promise.resolve()).then(async () => {
      const data = await this.readSettings();
      change(data);
      await this.writeSettings(data);
    });
    this.editing = next.catch(() => {});
    return next;
  }

  /** A line in the history file: what was kept, and what to go back to. */
  async remember(text, before) {
    if (!this.historyFile) return null;
    const id = randomBytes(4).toString("hex");
    await mkdir(dirname(this.historyFile), { recursive: true });
    await appendFile(this.historyFile, JSON.stringify({ id, at: Date.now(), text, before }) + "\n");
    return id;
  }

  async history() {
    if (!this.historyFile) return [];
    const text = await readFile(this.historyFile, "utf8").catch(() => "");
    return text
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }

  async inGit() {
    if (!this.flakeDir || !this.settingsFile) return false;
    const rel = relative(this.flakeDir, this.settingsFile);
    if (!rel || rel.startsWith("..")) return false;
    try {
      await git(this.flakeDir, ["rev-parse", "--is-inside-work-tree"]);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Another draft of the World that stands: the same value, so nothing for the
   * file, but a change to the person, which "undo" has to find.
   */
  async drafts(s, snap) {
    const d = driverFor(s);
    if (!d.draft) return null;
    const [was, is] = [d.draft(snap), d.draft(await d.snapshot(s))];
    return was && is && was.id === is.id && JSON.stringify(was) !== JSON.stringify(is) ? { was, is } : null;
  }

  /** Commit only the settings file, whatever else is staged in the repository. */
  async commit(subject, before) {
    if (!(await this.inGit())) return this.remember(subject, before);
    const rel = relative(this.flakeDir, this.settingsFile);
    const body = [subject, "", TRAILER, `${BEFORE}${JSON.stringify(before)}`].join("\n");
    // A program waiting for its yes stands in the file already (system.mjs);
    // it is not written into the history before that.
    const now = await readFile(this.settingsFile, "utf8");
    const approved = this.approved?.(now) ?? now;
    if (approved !== now) return await this.commitText(rel, approved, body);
    await git(this.flakeDir, ["add", "--", rel]);
    const empty = Object.values(before).some((b) => b.draft) ? ["--allow-empty"] : [];
    await git(this.flakeDir, ["commit", "--no-verify", "-q", ...empty, "-m", body, "--only", "--", rel]);
    return (await git(this.flakeDir, ["rev-parse", "--short", "HEAD"])).trim();
  }

  /** Commits this text as the file, and leaves the file and what is staged alone. */
  async commitText(rel, text, body) {
    const dir = await mkdtemp(join(tmpdir(), "virgil-"));
    const g = (args) => git(this.flakeDir, args, { GIT_INDEX_FILE: join(dir, "index") }).then((o) => o.trim());
    try {
      await writeFile(join(dir, "text"), text);
      const head = await g(["rev-parse", "HEAD"]);
      const top = await g(["rev-parse", "--show-prefix"]);
      await g(["read-tree", "HEAD"]);
      const blob = await g(["hash-object", "-w", "--no-filters", join(dir, "text")]);
      await g(["update-index", "--add", "--cacheinfo", `100644,${blob},${top}${rel}`]);
      const made = await g(["commit-tree", await g(["write-tree"]), "-p", head, "-m", body]);
      await g(["update-ref", "HEAD", made, head]);
      return await g(["rev-parse", "--short", made]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Write the previews down and commit them. */
  async keep() {
    // A screen change still waiting for "keep this display setup" is not
    // kept by closing the window: it goes back unless confirmed.
    const waiting = (id) => this.confirming.has(id);
    const items = [...this.pending.entries()].filter(([id]) => this.setting(id).keep !== false && !waiting(id));
    const transient = [...this.pending.keys()].filter((id) => this.setting(id).keep === false && !waiting(id));
    for (const id of transient) this.pending.delete(id);
    if (!items.length) {
      for (const id of [...this.pending.keys()]) if (!waiting(id)) this.pending.delete(id);
      this.events?.emit("pending", this.card());
      return { kept: 0 };
    }
    for (const [id] of items) await (this.queue.get(id)?.running ?? null);
    const data = await this.readSettings();
    const before = {};
    const said = [];
    for (const [id, p] of items) {
      const s = this.setting(id);
      const other = p.before === p.value ? await this.drafts(s, p.snap) : null;
      before[id] = { live: p.before, file: id in data.settings ? data.settings[id] : null, ...(other ? { draft: other.was } : {}) };
      data.settings[id] = p.value;
      said.push(other ? `${s.name} ${say(s, p.value)}: another draft` : sayChange(s, p.before, p.value));
    }
    // A mood is written down by its name first: "Autumn: Accent … → …; …".
    if (this.mood) said[0] = `${this.mood.name}: ${said[0]}`;
    this.mood = null;
    let commit = null;
    if (this.settingsFile) {
      await this.writeSettings(data);
      commit = await this.commit(said.join("; "), before).catch((e) => {
        this.log(`commit failed: ${e.message}`);
        return null;
      });
    }
    for (const [id] of items) this.pending.delete(id);
    this.events?.emit("pending", this.card());
    this.events?.emit("recent", null);
    return { kept: items.length, commit, message: said.join("; ") };
  }

  /** The last kept changes, from git log, in plain words. */
  async recent(n = 8) {
    if (!(await this.inGit())) {
      return (await this.history())
        .slice(-n)
        .reverse()
        .map((h) => ({ commit: h.id, at: h.at, text: h.text, undoable: Boolean(h.before) }));
    }
    const rel = relative(this.flakeDir, this.settingsFile);
    let out;
    try {
      const log = (...which) => git(this.flakeDir, ["log", `-n${n * 3}`, "--format=%h%x1f%ct%x1f%B%x1e", ...which]);
      // Another draft of a World changes no file: git lists those apart, and the two lists are read as one.
      const [file, drafts] = await Promise.all([log("--", rel), log("--fixed-strings", "--all-match", `--grep=${TRAILER}`, '--grep="draft":')]);
      const order = drafts.trim() ? (await git(this.flakeDir, ["log", "-n400", "--format=%h"])).split("\n") : [];
      const place = (rec) => (order.indexOf(rec.trim().split("\x1f")[0]) + 1 || order.length + 1);
      out = !order.length ? file : [...new Set([...file.split("\x1e"), ...drafts.split("\x1e")].map((r) => r.trim()).filter(Boolean))].sort((a, b) => place(a) - place(b)).join("\x1e");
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
    let before;
    if (await this.inGit()) {
      const body = await git(this.flakeDir, ["show", "-s", "--format=%B", commit]);
      const line = body.split("\n").find((l) => l.startsWith(BEFORE));
      if (!line || !body.includes(TRAILER)) throw new Error("that change was not made with Virgil");
      before = JSON.parse(line.slice(BEFORE.length));
    } else {
      before = (await this.history()).find((h) => h.id === commit)?.before;
      if (!before) throw new Error("that change cannot be undone from here");
    }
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
        const d = driverFor(s);
        const snap = b.draft && d.redraft ? await d.snapshot(s) : null;
        await this.applyLatest(s, v);
        if (snap) {
          await d.redraft(s, b.draft);
          const stood = now === b.live ? d.draft(snap) : null;
          if (stood) back[id].draft = stood;
          said.push(`${s.name} ${say(s, b.live)}: the draft before`);
          continue;
        }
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
  async applyFile(data, { only, start = false } = {}) {
    const results = [];
    for (const [id, raw] of Object.entries(data.settings || {})) {
      if (only && !only.includes(id)) continue;
      const s = this.cat.byId.get(id);
      if (!s || s.level !== "user" || s.keep === false) continue;
      // What the keys on the keyboard change all day stays as it was left.
      if (start && s.atStart === false) continue;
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
