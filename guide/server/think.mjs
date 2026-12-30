// A model that thinks on this computer: chosen in the window with its size
// said first, fetched, tried, used and removed without a password. Ollama
// runs it as the person's own process, on 127.0.0.1 and on a port of its own,
// with a folder of its own; it starts when a model is fetched or used and
// ends with Virgil. Nothing of it is in the download of Tlonix: the engine
// comes from nixpkgs' cache, the models (../models.json) from Ollama's
// library, and only when one is picked.
//
// (tlonix.ai.local, the system's own Ollama, is another path and stays as it is:
// provider.mjs.)

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { fail, gb, machine, SPARE } from "./speech.mjs";

export const MODELS = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../models.json"), "utf8"));

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = createServer().on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

export class Thinking {
  /** dir: where the engine and the models are kept; engine: speech.mjs' Engine. */
  constructor({ dir, engine, events, models = MODELS, look = machine, log = () => {} }) {
    Object.assign(this, { dir, engine, events, models, look, log });
    this.job = null; // { id, stage, done, total, abort }
    this.trouble = null; // { id, message }
    this.server = null; // { p, ready: Promise<url> }
  }

  model(id) {
    return this.models.models.find((m) => m.id === id);
  }
  /** Ollama writes a model's manifest last, so it is here whole or not at all. */
  manifest(m) {
    const [name, tag = "latest"] = m.tag.split(":");
    return join(this.dir, "models/manifests/registry.ollama.ai/library", name, tag);
  }
  here(m) {
    return Boolean(m) && this.engine.here && existsSync(this.manifest(m));
  }
  /** The ids that can be used now. */
  get ready() {
    return this.models.models.filter((m) => this.here(m)).map((m) => m.id);
  }
  needs(m) {
    const engine = this.engine.here ? { bytes: 0, disk: 0 } : this.models.engine;
    return { download: m.bytes + engine.bytes, disk: m.bytes + engine.disk };
  }
  why(m, pc) {
    if (!this.engine.possible && !this.engine.here) return "Not for this computer.";
    if (!this.here(m) && pc.free < this.needs(m).disk + SPARE) return `Too little space: it needs ${gb(this.needs(m).disk + SPARE)} free, and ${gb(pc.free)} are.`;
    // "8 GB" of memory is a little less once the hardware has had its share.
    if (pc.memory < m.computer * 0.9) return `Too little memory: made for ${Math.round(m.computer / 1e9)} GB or more.`;
    return null;
  }
  /** The most able that fits: models.json lists them from the lightest up. */
  best(pc) {
    return this.models.models.findLast((m) => !this.why(m, pc))?.id ?? null;
  }
  async view() {
    await mkdir(this.dir, { recursive: true });
    const pc = await this.look(this.dir);
    return {
      best: this.best(pc),
      free: pc.free,
      metered: pc.metered,
      job: this.job && { id: this.job.id, stage: this.job.stage, done: this.job.done, total: this.job.total },
      trouble: this.trouble,
      models: this.models.models.map((m) => ({ id: m.id, name: m.name, note: m.note, maker: m.maker, right: m.right, of: m.of, seconds: m.seconds, first: m.first, memory: m.memory, here: this.here(m), why: this.why(m, pc), ...this.needs(m) })),
    };
  }
  tell() {
    this.view().then((v) => this.events?.emit("thinking", v), (e) => this.log(e.message));
  }

  // ── the engine, running ──
  start() {
    if (this.server) return this.server.ready;
    const server = (this.server = { p: null });
    const gone = (why) => {
      if (this.server === server) this.server = null;
      return fail(`The model on this computer did not start (${why}).`, 503);
    };
    server.ready = (async () => {
      const port = await freePort();
      const url = `http://127.0.0.1:${port}`;
      if (this.server !== server) throw gone("stopped");
      const env = { ...process.env, HOME: this.dir, OLLAMA_HOST: `127.0.0.1:${port}`, OLLAMA_MODELS: join(this.dir, "models"), OLLAMA_NO_CLOUD: "1", OLLAMA_NOHISTORY: "1", OLLAMA_MAX_LOADED_MODELS: "1", OLLAMA_NUM_PARALLEL: "1" };
      const p = (server.p = spawn(join(this.engine.at(0), "bin/ollama"), ["serve"], { stdio: ["ignore", "ignore", "ignore"], env }));
      let ended = null;
      p.on("error", (e) => (ended = e.message));
      p.on("exit", (code) => {
        ended ??= `ended with ${code}`;
        if (this.server === server) this.server = null;
      });
      for (let i = 0; i < 150; i++) {
        if (ended) throw gone(ended);
        const up = await fetch(`${url}/api/version`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);
        if (up) return url;
        await new Promise((r) => setTimeout(r, 100));
      }
      p.kill();
      throw gone("no answer");
    })();
    server.ready.catch(() => {});
    return server.ready;
  }
  /** Ends the engine, and with it the memory a model takes. */
  rest() {
    this.server?.p?.kill();
    this.server = null;
  }
  /** fetch() for model/ollama.mjs: the engine starts when the first question comes. */
  get call() {
    return async (address, init) => fetch((await this.start()) + new URL(address).pathname, init);
  }

  // ── fetching a model ──
  /** Resolves to true when the model is here and may be used. */
  async fetch(id) {
    const m = this.model(id);
    if (!m) throw fail("That model is not on the list.", 400);
    if (this.job) throw fail("One is being fetched already.", 409);
    if (this.here(m)) return true;
    const abort = new AbortController();
    this.job = { id, stage: "engine", done: 0, total: m.bytes, abort };
    this.trouble = null;
    this.tell();
    try {
      const no = this.why(m, await this.look(this.dir));
      if (no) throw fail(no);
      if (!this.engine.here) await this.engine.fetch();
      abort.signal.throwIfAborted();
      const url = await this.start();
      this.job.stage = "download";
      await this.pull(url, m, abort.signal);
      return true;
    } catch (e) {
      if (!abort.signal.aborted) {
        this.log(`model ${id}: ${e.message}`);
        this.trouble = { id, message: e.status ? e.message : /no space/i.test(e.message) ? "The disk is full." : "The download stopped. Try again, and it goes on from where it was." };
      }
      return false;
    } finally {
      this.job = null;
      this.tell();
    }
  }
  async pull(url, m, signal) {
    const res = await fetch(`${url}/api/pull`, { method: "POST", signal, body: JSON.stringify({ model: m.tag }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parts = new Map(); // a model comes in several files, each told on its own
    let told = 0;
    let done = false;
    for await (const line of createInterface({ input: Readable.fromWeb(res.body) })) {
      if (!line.trim()) continue;
      const ev = JSON.parse(line);
      if (ev.error) throw new Error(ev.error);
      if (ev.status === "success") done = true;
      if (!ev.digest || !ev.total) continue;
      parts.set(ev.digest, ev.completed || 0);
      this.job.done = [...parts.values()].reduce((a, b) => a + b, 0);
      if (Date.now() - told > 500) {
        told = Date.now();
        this.tell();
      }
    }
    signal.throwIfAborted();
    if (!done) throw new Error("cut short");
  }
  stop() {
    this.job?.abort.abort(new Error("stopped"));
  }
  /** What was fetched of it goes too; with the last model the engine goes, and the space is free again. */
  async remove(id) {
    const m = this.model(id);
    if (!m) throw fail("That model is not on the list.", 400);
    if (this.job) throw fail("Another one is being fetched. Stop that first.", 409);
    if (this.here(m)) {
      const url = await this.start();
      const r = await fetch(`${url}/api/delete`, { method: "DELETE", body: JSON.stringify({ model: m.tag }) });
      if (!r.ok) throw fail("It could not be removed.");
    }
    if (!this.ready.length) {
      this.rest();
      await rm(join(this.dir, "models"), { recursive: true, force: true });
      await this.engine.remove();
    }
    this.trouble = null;
    this.tell();
  }
}
