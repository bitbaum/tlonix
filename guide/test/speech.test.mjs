// How Virgil hears, on every kind of computer: a small disk, little memory, no
// network, a download cut short, a language only one model knows. The engine,
// the models and the companies are stand-ins, so these run anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SPEECH, Speech } from "../server/speech.mjs";

const GB = 1e9;
const BIG = { free: 200 * GB, memory: 16 * GB, metered: false };
const bin = mkdtempSync(join(tmpdir(), "speech-bin-"));
const script = (name, body) => {
  writeFileSync(join(bin, name), body);
  chmodSync(join(bin, name), 0o755);
  return join(bin, name);
};
// ffmpeg hands the sound through; the engine says how much sound it was given.
script("ffmpeg", '#!/bin/sh\ncase "$*" in *pipe:0*) exec cat ;; esac\n');
script("whisper-cli", "#!/bin/sh\necho ' [_BEG_] heard by whisper'\n");
process.env.PATH = `${bin}:${process.env.PATH}`;
const ENGINE = script("python3", `#!${process.execPath}
const fs = require("fs"), [, , , what, a, b, ...names] = process.argv;
if (what === "unpack") { for (const n of names) fs.writeFileSync(b + "/" + n, fs.readFileSync(a)); process.exit(0); }
console.log('{"ready":true}');
let buf = Buffer.alloc(0);
process.stdin.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const i = buf.indexOf(10); if (i < 0) return;
    const n = Number(buf.subarray(0, i)); if (buf.length < i + 1 + n) return;
    const s = buf.subarray(i + 1, i + 1 + n).toString(); buf = buf.subarray(i + 1 + n);
    if (s === "die") { console.error("out of memory"); process.exit(3); }
    console.log(JSON.stringify(s === "bad" ? { error: "bad sound" } : { text: "heard " + s }));
  }
});
`);

const SOUND = Buffer.from("an archive, as it comes from the network");
const MODELS = {
  ...SPEECH,
  models: SPEECH.models.map((m) => ({ ...m, bytes: SOUND.length, sha256: createHash("sha256").update(SOUND).digest("hex") })),
};
function make(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), "speech-"));
  const engine = { possible: true, here: false, fetched: 0, command: () => ({ python: ENGINE, path: "" }), async fetch() { this.fetched++; this.here = true; }, async remove() { this.here = false; } };
  const kept = new Map();
  const keys = { read: async (v, use) => kept.get(`${use}-${v}`) ?? null, store: async (v, k, use) => void kept.set(`${use}-${v}`, k), clear: async (v, use) => void kept.delete(`${use}-${v}`) };
  const s = new Speech({ dir: join(dir, "models"), file: join(dir, "state/speech.json"), workDir: join(dir, "work"), engine, keys, models: MODELS, events: new EventEmitter(), look: async () => BIG, get: async () => new Response(SOUND), ...over });
  return Object.assign(s, { kept, root: dir });
}

test("nothing is chosen for the person: no model, no key, and the microphone says what to do", async () => {
  const s = make();
  assert.equal(s.now, null);
  await assert.rejects(s.hear(Buffer.from("x")), /Choose how Virgil hears you/);
  assert.equal((await s.view()).models.every((m) => !m.here), true);
});

test("the size is said before anything is fetched, with the engine in it the first time only", async () => {
  const s = make();
  const [m] = s.models.models;
  assert.equal(s.needs(m).disk, m.disk + SPEECH.engine.disk);
  await s.fetch("english");
  assert.equal(s.needs(s.model("european")).disk, s.model("european").disk);
});

test("what suits a computer: its language, its memory and its disk", async () => {
  const best = (language, pc) => make({ language }).best({ ...BIG, ...pc });
  assert.equal(best("en"), "english");
  assert.equal(best("de_CH.UTF-8"), "european");
  assert.equal(best("gsw"), "european");
  assert.equal(best("ja"), "world");
  assert.equal(best("auto"), "european");
  assert.equal(best("de", { memory: 4 * GB }), "world", "German on 4 GB: the big one does not fit");
  assert.equal(best("en", { memory: 1 * GB }), "online");
  assert.equal(best("en", { free: 1 * GB }), "online", "a full disk: online");
  const noEngine = make({ language: "en" });
  noEngine.engine.possible = false;
  assert.equal(noEngine.best(BIG), "world", "no engine for this computer: whisper needs none");
});

test("a model that does not fit is shown with the reason, and is not fetched", async () => {
  let asked = 0;
  const s = make({ look: async () => ({ ...BIG, free: 0.5 * GB }), get: async () => (asked++, new Response(SOUND)) });
  assert.match((await s.view()).models[0].why, /Too little space: it needs .* and 500 MB are/);
  await s.fetch("english");
  assert.equal(asked, 0);
  assert.match(s.trouble.message, /Too little space/);
  assert.equal(s.now, null);
});

test("a model is fetched, checked, unpacked, used, and is still chosen after a restart", async () => {
  const s = make();
  await s.fetch("english");
  assert.equal(s.trouble, null);
  assert.equal(s.engine.fetched, 1);
  assert.equal(s.now, "english");
  assert.equal(existsSync(join(s.dir, "english.part")), false);
  const both = await Promise.all([s.hear(Buffer.from("one")), s.hear(Buffer.from("two"))]);
  assert.deepEqual(both, ["heard one", "heard two"]);
  s.rest();
  const again = await make({ dir: s.dir, file: s.file, engine: s.engine }).load();
  assert.equal(again.now, "english");
});

test("a download cut short goes on from where it was", async () => {
  const ranges = [];
  const s = make({
    get: async (url, { headers }) => {
      ranges.push(headers.range);
      if (!headers.range) return new Response(new ReadableStream({ start(c) { c.enqueue(SOUND.subarray(0, 10)); }, async pull(c) {
        // Once what came is written down; before that a busy computer loses it.
        while ((await stat(join(s.dir, "english.part")).catch(() => null))?.size !== 10) await new Promise((r) => setTimeout(r, 5));
        c.error(new Error("the network went"));
      } }));
      return new Response(SOUND.subarray(10), { status: 206 });
    },
  });
  await s.fetch("english");
  assert.match(s.trouble.message, /goes on from where it was/);
  assert.equal(s.now, null);
  await s.fetch("english");
  assert.deepEqual(ranges, [undefined, "bytes=10-"]);
  assert.equal(s.now, "english");
});

test("a file that is not the one it should be is thrown away", async () => {
  const s = make({ get: async () => new Response(Buffer.alloc(SOUND.length, 1)) });
  await s.fetch("english");
  assert.match(s.trouble.message, /not the file it should be/);
  assert.equal(existsSync(join(s.dir, "english.part")), false);
  assert.equal(s.now, null);
});

test("stopping a download is not an error", async () => {
  const s = make({ get: async (url, { signal }) => new Response(new ReadableStream({ start(c) { c.enqueue(SOUND.subarray(0, 5)); signal.addEventListener("abort", () => c.error(signal.reason)); } })) });
  const going = s.fetch("english");
  setTimeout(() => s.stop(), 50);
  await going;
  assert.equal(s.trouble, null);
  assert.equal(s.job, null);
});

test("a model that falls over is an error once, and the next sentence is heard", async () => {
  const s = make();
  await s.fetch("english");
  await assert.rejects(s.hear(Buffer.from("bad")), /bad sound/);
  await assert.rejects(s.hear(Buffer.from("die")), /out of memory|ended/);
  assert.equal(await s.hear(Buffer.from("again")), "heard again");
  s.rest();
});

test("removing the last model gives all of its space back", async () => {
  const s = make();
  await s.fetch("english");
  await s.remove("english");
  assert.equal(s.now, null);
  assert.equal(s.engine.here, false);
  assert.equal(existsSync(join(s.dir, "english")), false);
});

test("a language no quick model knows is heard by whisper, without the engine", async () => {
  const s = make({ language: "ja" });
  await s.fetch("world");
  assert.equal(s.engine.fetched, 0);
  assert.equal(await s.hear(Buffer.from("x")), "heard by whisper");
});

test("online: the person's key, in the keyring and never in a file or in what the window sees", async () => {
  const sent = [];
  const s = make({ probe: async () => ({ ok: true, status: 200, message: "", models: ["a-chat-model"] }), cloud: async (o) => (sent.push(o), { text: " hello " }) });
  assert.deepEqual((await s.check("groq", "gsk-0123456789")).models, ["whisper-large-v3-turbo"]);
  await assert.rejects(s.check("evil.example", "x"), /not on the list/);
  await s.own("groq", "gsk-0123456789");
  assert.equal(await s.hear(Buffer.from("x")), "hello");
  assert.equal(sent[0].chain[0].model, "whisper-large-v3-turbo");
  assert.equal(s.kept.get("speech-groq"), "gsk-0123456789");
  assert.ok(!readFileSync(s.file, "utf8").includes("gsk-"));
  assert.ok(!JSON.stringify(await s.view()).includes("gsk-"));
  await s.forgetKey();
  assert.equal(s.kept.size, 0);
  assert.equal(s.now, null);
});

test("online fails: a model on this computer answers; what was said here never goes online", async () => {
  let calls = 0;
  const s = make({ cloud: async () => { calls++; throw new Error("no network"); } });
  await s.own("openai", "sk-0123456789");
  await assert.rejects(s.hear(Buffer.from("x")), /did not answer/);
  await s.fetch("english");
  await s.pick("online");
  assert.equal(await s.hear(Buffer.from("x")), "heard x");
  await s.pick("english");
  await assert.rejects(s.hear(Buffer.from("bad")), /bad sound/);
  assert.equal(calls, 2);
  s.rest();
});

test("what the configuration names works as before, until another is picked", async () => {
  const s = make({ given: { model: "/a/model.bin", language: "en" } });
  assert.equal(s.now, "given");
  assert.equal(await s.hear(Buffer.from("x")), "heard by whisper");
  await s.fetch("english");
  assert.equal(s.now, "english");
  await s.pick("");
  assert.equal(s.now, "given");
});

test("the list: pinned files, plain https, sums and sizes", () => {
  for (const m of SPEECH.models) {
    assert.match(m.sha256, /^[0-9a-f]{64}$/);
    assert.match(m.url, /^https:\/\//);
    assert.ok(m.bytes > 1e6 && m.disk >= m.files.length);
  }
});
