// Where speech is turned into text: on this computer, with a model the person
// chose and saw the size of first, or online with their own key. Nothing is
// chosen for them, and nothing of it is in the download of Tlonix: the models
// (speech.json) and the engine that runs them are fetched when one is picked.
//
// What is said goes online only if online was picked. If that fails, a model
// on this computer answers instead; never the other way round.

import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import { availableParallelism, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { transcribe as online, whisperLanguage } from "@bitbaum/ai-kit";
import { byokChain, byokVendor } from "@bitbaum/ai-kit/byok";
import { probeByokKey } from "@bitbaum/ai-kit/byok-probe";
import { keyring } from "./model/choice.mjs";
import { threads, toPcm, transcribe as whisper } from "./voice.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const SPEECH = JSON.parse(readFileSync(join(here, "../speech.json"), "utf8"));
const EARS = join(here, "ears.py");
const REST = 5 * 60_000; // a model nobody speaks to is put away
export const SPARE = 2e9; // what a download always leaves free on the disk

export const fail = (message, status = 500) => Object.assign(new Error(message), { status });
export const gb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
const run = (cmd, args, timeout = 0) =>
  new Promise((resolve, reject) => execFile(cmd, args, { timeout, maxBuffer: 1 << 20 }, (e, out, err) => (e ? reject(new Error(String(err || e.message).trim().split("\n").pop())) : resolve(String(out)))));

let metered = null; // asked at most twice a minute: a download tells often
/** The computer, as far as a model cares. */
export async function machine(dir) {
  const fs = await statfs(dir);
  metered ??= run("nmcli", ["-t", "-f", "GENERAL.METERED", "device", "show"], 2000).then((o) => /:yes/.test(o), () => false);
  setTimeout(() => (metered = null), 30_000).unref();
  return { free: fs.bavail * fs.bsize, memory: totalmem(), metered: await metered };
}

/**
 * An engine as Nix has it, fetched and never built. Speech is three parts
 * (python, sherpa-onnx, numpy); thinking is one (Ollama, think.mjs).
 */
export class Engine {
  constructor({ paths = "", dir, parts = 3 }) {
    this.paths = paths.split(":").filter(Boolean);
    this.dir = dir;
    this.parts = [...Array(parts).keys()];
  }
  get possible() {
    return this.paths.length === this.parts.length;
  }
  // The links hold it: an engine from before a system update works on until
  // the next one is here.
  at(n) {
    return join(this.dir, n ? `engine-${n + 1}` : "engine");
  }
  get here() {
    return this.parts.every((n) => existsSync(this.at(n)));
  }
  async fetch() {
    if (!this.possible) throw fail("This copy of Virgil cannot fetch what runs a model here. Online works.");
    await mkdir(this.dir, { recursive: true });
    await run("nix-store", ["--realise", ...this.paths, "--add-root", this.at(0), "--max-jobs", "0"], 30 * 60_000);
  }
  async remove() {
    for (const n of this.parts) await rm(this.at(n), { force: true });
  }
  command() {
    const site = (n) => {
      const lib = join(this.at(n), "lib");
      return join(lib, readdirSync(lib).find((d) => d.startsWith("python3.")), "site-packages");
    };
    return { python: join(this.at(0), "bin/python3"), path: [1, 2].map(site).join(":") };
  }
}

export class Speech {
  /**
   * dir: where models are kept; file: the choice; given: the whisper.cpp model
   * the configuration names, if any ({ model, language }).
   */
  constructor({ dir, file, engine, given = null, language = "en", workDir, events, keys = keyring, models = SPEECH, probe = probeByokKey, cloud = online, look = machine, get = fetch, log = () => {} }) {
    Object.assign(this, { dir, file, engine, given, language, workDir, events, keys, models, probe, cloud, look, get, log });
    this.saved = { pick: "", vendor: null };
    this.job = null; // { id, done, total, stage, abort }
    this.trouble = null; // { id, message }
    this.ears = null;
    this.queue = Promise.resolve();
  }

  async load() {
    const s = await readFile(this.file, "utf8").then(JSON.parse).catch(() => ({}));
    const vendor = this.models.online.some((o) => o.vendor === s.vendor) ? s.vendor : null;
    const pick = this.model(s.pick) || (s.pick === "online" && vendor) ? s.pick : "";
    this.saved = { pick, vendor };
    return this;
  }
  async save(next) {
    this.saved = { ...this.saved, ...next };
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(this.saved) + "\n", { mode: 0o600 });
    this.tell();
  }
  tell() {
    this.view().then((v) => this.events?.emit("speech", v), (e) => this.log(e.message));
  }

  model(id) {
    return this.models.models.find((m) => m.id === id);
  }
  folder(m) {
    return join(this.dir, m.id);
  }
  here(m) {
    return m.files.every((f) => existsSync(join(this.folder(m), f))) && (m.engine !== "sherpa" || this.engine.here);
  }
  /** What a press of the microphone uses now: a model's id, "online", "given" or null. */
  get now() {
    const { pick } = this.saved;
    if (pick === "online") return "online";
    if (pick && this.here(this.model(pick))) return pick;
    if (this.given?.model) return "given";
    return this.models.models.find((m) => this.here(m))?.id ?? null;
  }

  needs(m) {
    const engine = m.engine === "sherpa" && !this.engine.here ? this.models.engine : { bytes: 0, disk: 0 };
    // The archive and what comes out of it stand side by side for a moment.
    return { download: m.bytes + engine.bytes, disk: m.disk + engine.disk, peak: m.bytes + m.disk + engine.disk };
  }
  why(m, pc) {
    if (m.engine === "sherpa" && !this.engine.possible && !this.engine.here) return "Not for this computer.";
    if (!this.here(m) && pc.free < this.needs(m).peak + SPARE) return `Too little space: it needs ${gb(this.needs(m).peak + SPARE)} free while it is set up, and ${gb(pc.free)} are.`;
    if (pc.memory < m.memory * 4) return `Too little memory: made for ${gb(m.memory * 4)} or more.`;
    return null;
  }
  /** The first that hears the person's language and fits; else online. */
  best(pc) {
    const lang = whisperLanguage(this.language) || null;
    const hears = (m) => (lang ? m.languages.includes(lang) || m.languages.includes("*") : m.languages.length > 1);
    return this.models.models.find((m) => hears(m) && !this.why(m, pc))?.id ?? "online";
  }
  async view() {
    await mkdir(this.dir, { recursive: true });
    const pc = await this.look(this.dir);
    const best = this.best(pc);
    return {
      now: this.now,
      best,
      free: pc.free,
      metered: pc.metered,
      given: Boolean(this.given?.model),
      job: this.job && { id: this.job.id, stage: this.job.stage, done: this.job.done, total: this.job.total },
      trouble: this.trouble,
      models: this.models.models.map((m) => ({ id: m.id, name: m.name, note: m.note, maker: m.maker, here: this.here(m), why: this.why(m, pc), ...this.needs(m) })),
      vendor: this.saved.vendor,
      vendors: this.models.online.map(({ vendor }) => {
        const { id, label, keyUrl, keyHint } = byokVendor(vendor);
        return { id, label, keyUrl, keyHint };
      }),
    };
  }

  // ── choosing ──
  async pick(id) {
    if (id === "online") {
      if (!this.saved.vendor) throw fail("Online speech needs a key first.", 400);
    } else if (id !== "" && !(this.model(id) && this.here(this.model(id)))) throw fail("That is not on this computer.", 400);
    this.rest();
    this.trouble = null;
    await this.save({ pick: id });
  }
  async check(vendor, key) {
    const known = this.models.online.find((o) => o.vendor === vendor);
    if (!known) throw fail("That company is not on the list.", 400);
    const r = await this.probe(vendor, String(key || ""));
    return { ok: r.ok, models: r.ok ? [known.model] : [], suggested: r.ok ? known.model : null, message: r.message, reachable: r.status !== null };
  }
  /** The key is kept apart from the one Virgil thinks with: forgetting one keeps the other. */
  async own(vendor, key) {
    if (!this.models.online.some((o) => o.vendor === vendor) || !/^\S{8,400}$/.test(String(key))) throw fail("That does not look like a key.", 400);
    await this.keys.store(vendor, key, "speech");
    this.rest();
    await this.save({ pick: "online", vendor });
  }
  async forgetKey() {
    if (this.saved.vendor) await this.keys.clear(this.saved.vendor, "speech");
    await this.save({ pick: this.saved.pick === "online" ? "" : this.saved.pick, vendor: null });
  }

  // ── fetching a model ──
  async fetch(id) {
    const m = this.model(id);
    if (!m) throw fail("That model is not on the list.", 400);
    if (this.job) throw fail("One is being fetched already.", 409);
    if (this.here(m)) return this.pick(id);
    const abort = new AbortController();
    this.job = { id, stage: "download", done: 0, total: m.bytes, abort };
    this.trouble = null;
    this.tell();
    try {
      await mkdir(this.dir, { recursive: true });
      const no = this.why(m, await this.look(this.dir));
      if (no) throw fail(no);
      const got = await this.download(m, abort.signal);
      // From here on it is unpacked and set up, which takes seconds.
      this.job.stage = "engine";
      this.tell();
      if (m.engine === "sherpa" && !this.engine.here) await this.engine.fetch();
      if (abort.signal.aborted) throw abort.signal.reason;
      await this.place(m, got);
      await this.pick(id);
    } catch (e) {
      if (!abort.signal.aborted) {
        this.log(`speech model ${id}: ${e.message}`);
        this.trouble = { id, message: e.status || e.known ? e.message : /ENOSPC/.test(e.code || e.message) ? "The disk is full." : "The download stopped. Try again, and it goes on from where it was." };
      }
    } finally {
      this.job = null;
      this.tell();
    }
  }
  stop() {
    this.job?.abort.abort(new Error("stopped"));
  }
  async download(m, signal) {
    const part = join(this.dir, `${m.id}.part`);
    let have = await stat(part).then((s) => s.size, () => 0);
    if (have > m.bytes) {
      await rm(part);
      have = 0;
    }
    if (have < m.bytes) {
      const res = await this.get(m.url, { signal, headers: have ? { range: `bytes=${have}-` } : {} });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (res.status !== 206) have = 0;
      this.job.done = have;
      let told = 0;
      const count = async function* (body) {
        for await (const chunk of body) {
          this.job.done += chunk.length;
          if (Date.now() - told > 500) {
            told = Date.now();
            this.tell();
          }
          yield chunk;
        }
      }.bind(this);
      await pipeline(Readable.fromWeb(res.body), count, createWriteStream(part, { flags: have ? "a" : "w" }), { signal });
    }
    const hash = createHash("sha256");
    await pipeline(createReadStream(part), hash);
    if (hash.digest("hex") !== m.sha256) {
      await rm(part, { force: true });
      throw fail("What arrived is not the file it should be, so it was thrown away. Try again.");
    }
    return part;
  }
  /** Whole or not at all: a folder with the model's name holds all of it. */
  async place(m, got) {
    const next = `${this.folder(m)}.new`;
    await rm(next, { recursive: true, force: true });
    await mkdir(next, { recursive: true });
    if (m.engine === "sherpa") {
      await run(this.engine.command().python, [EARS, "unpack", got, next, ...m.files], 10 * 60_000);
      await rm(got);
    } else await rename(got, join(next, m.files[0]));
    await rm(this.folder(m), { recursive: true, force: true });
    await rename(next, this.folder(m));
  }
  async remove(id) {
    const m = this.model(id);
    if (!m) throw fail("That model is not on the list.", 400);
    if (this.job?.id === id) throw fail("It is being fetched.", 409);
    this.rest();
    await rm(this.folder(m), { recursive: true, force: true });
    await rm(join(this.dir, `${id}.part`), { force: true });
    if (!this.models.models.some((x) => x.engine === "sherpa" && existsSync(this.folder(x)))) await this.engine.remove();
    await this.save({ pick: this.saved.pick === id ? "" : this.saved.pick });
  }

  // ── hearing ──
  /** The microphone was pressed: the model is read while the person speaks. */
  warm() {
    const m = this.model(this.now);
    if (m?.engine === "sherpa") this.open(m).ready.catch(() => {});
  }
  open(m) {
    if (this.ears?.id === m.id) return this.ears;
    this.rest();
    const { python, path } = this.engine.command();
    const p = spawn(python, [EARS, "hear", m.kind, this.folder(m), threads()], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, PYTHONPATH: path } });
    const waiting = [];
    let last = "";
    const next = () => new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    const ears = { id: m.id, p, next, ready: next() };
    ears.ready.catch(() => {});
    p.stderr.on("data", (d) => (last = String(d).trim().split("\n").pop() || last));
    p.stdin.on("error", () => {});
    createInterface({ input: p.stdout }).on("line", (l) => waiting.shift()?.resolve(JSON.parse(l)));
    const gone = (why) => {
      if (this.ears === ears) this.ears = null;
      for (const w of waiting.splice(0)) w.reject(new Error(why));
    };
    p.on("error", (e) => gone(e.message));
    p.on("exit", (code) => gone(last || `ended (${code})`));
    this.ears = ears;
    this.linger();
    return ears;
  }
  linger() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.rest(), REST);
    this.timer.unref?.();
  }
  rest() {
    clearTimeout(this.timer);
    this.ears?.p.kill();
    this.ears = null;
  }

  async onThisComputer(m, audio) {
    if (m.engine === "whisper") return whisper(audio, { model: join(this.folder(m), m.files[0]), workDir: this.workDir, language: whisperLanguage(this.language) || "auto" });
    const pcm = await toPcm(audio);
    if (!pcm.length) return "";
    // One at a time: the pipe answers in the order it was asked.
    const turn = this.queue.then(async () => {
      const ears = this.open(m);
      await ears.ready;
      const said = ears.next();
      ears.p.stdin.write(`${pcm.length}\n`);
      ears.p.stdin.write(pcm);
      const slow = setTimeout(() => ears.p.kill(), 60_000);
      const r = await said.finally(() => clearTimeout(slow));
      this.linger();
      if (r.error) throw new Error(r.error);
      return r.text;
    });
    this.queue = turn.catch(() => {});
    return turn;
  }
  async overTheNetwork(audio) {
    const { vendor } = this.saved;
    const apiKey = await this.keys.read(vendor, "speech");
    if (!apiKey) throw fail("The key for online speech is gone from the keyring. Enter it again.", 503);
    const { chain, env } = byokChain({ vendor, apiKey, model: this.models.online.find((o) => o.vendor === vendor).model });
    const r = await this.cloud({ audio: new Blob([audio]), filename: Buffer.from(audio.subarray(0, 4)).toString() === "RIFF" ? "speech.wav" : "speech.webm", language: this.language, chain, env, timeoutMs: 15_000 });
    return r.text.trim();
  }

  /**
   * Quick enough to read along while somebody speaks, and on this computer:
   * the same sound is read again and again, which no company should get.
   */
  get along() {
    return this.model(this.now)?.engine === "sherpa";
  }

  async hear(audio) {
    const now = this.now;
    if (!now) throw fail("Choose how Virgil hears you first.", 503);
    if (now === "given") return whisper(audio, { ...this.given, workDir: this.workDir });
    if (now !== "online") return this.onThisComputer(this.model(now), audio);
    try {
      return await this.overTheNetwork(audio);
    } catch (e) {
      this.log(`online speech: ${e.message}`);
      const m = this.models.models.find((x) => this.here(x));
      if (m) return this.onThisComputer(m, audio);
      if (this.given?.model) return whisper(audio, { ...this.given, workDir: this.workDir });
      throw e.status === 503 ? e : fail("Online speech did not answer. A model on this computer would work without the network.", 502);
    }
  }
}
