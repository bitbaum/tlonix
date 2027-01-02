// The Models page behind the window: a model fetched to this computer without
// a password, run, used and removed; a key that is kept and checked again; and
// the price list, asked for once and only on request. Ollama is a small
// stand-in with the same doors, started as the person's own process.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { choicesUnder, namedIn } from "../server/apps.mjs";
import { Compare, comparable } from "../server/compare.mjs";
import { Chosen } from "../server/model/choice.mjs";
import { Falls } from "../server/model/falls.mjs";
import { openRouterKey } from "../server/signin.mjs";
import { Engine } from "../server/speech.mjs";
import { MODELS, Thinking } from "../server/think.mjs";

const GB = 1e9;
const PC = { free: 200 * GB, memory: 16 * GB, metered: false };
const LIST = {
  engine: { bytes: 20, disk: 80 },
  models: [
    { id: "small", tag: "tiny:1b", name: "Small", note: "", maker: "X", right: 9, of: 20, seconds: 5, bytes: 1000, memory: 1 * GB, computer: 8 * GB },
    { id: "large", tag: "big:4b", name: "Large", note: "", maker: "X", right: 15, of: 20, seconds: 9, bytes: 3000, memory: 4 * GB, computer: 16 * GB },
  ],
};
const OLLAMA = `#!${process.execPath}
const http = require("http"), fs = require("fs"), path = require("path");
const [host, port] = process.env.OLLAMA_HOST.split(":");
const at = (tag) => path.join(process.env.OLLAMA_MODELS, "manifests/registry.ollama.ai/library", ...tag.split(":"));
fs.writeFileSync(path.join(process.env.HOME, "started"), process.pid + " " + host);
http.createServer(async (req, res) => {
  let b = ""; for await (const c of req) b += c;
  const body = b ? JSON.parse(b) : {};
  if (req.url === "/api/version") return res.end("{}");
  if (req.url === "/api/pull") {
    const say = (o) => res.write(JSON.stringify(o) + "\\n");
    say({ status: "pulling manifest" });
    say({ status: "pulling", digest: "a", total: 900, completed: 400 });
    if (process.env.FAKE_SLOW) return;
    if (process.env.FAKE_ERROR) { say({ error: process.env.FAKE_ERROR }); return res.end(); }
    await new Promise((r) => setTimeout(r, 60));
    say({ status: "pulling", digest: "a", total: 900, completed: 900 });
    say({ status: "pulling", digest: "b", total: 100, completed: 100 });
    fs.mkdirSync(path.dirname(at(body.model)), { recursive: true });
    fs.writeFileSync(at(body.model), "{}");
    say({ status: "success" });
    return res.end();
  }
  if (req.url === "/api/delete") { fs.rmSync(at(body.model)); return res.end(); }
  if (req.url === "/api/chat") return res.end(JSON.stringify({ model: body.model, message: { role: "assistant", content: "No setting fits." }, done: true }) + "\\n");
  res.statusCode = 404; res.end();
}).listen(+port, host);
`;

function make(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), "think-"));
  // What nix-store --realise --add-root leaves: a link to the engine. Here, the engine itself.
  const engine = new Engine({ paths: "/nix/store/x-ollama", dir, parts: 1 });
  engine.fetched = 0;
  engine.fetch = async () => {
    engine.fetched++;
    mkdirSync(join(dir, "engine/bin"), { recursive: true });
    writeFileSync(join(dir, "engine/bin/ollama"), OLLAMA);
    chmodSync(join(dir, "engine/bin/ollama"), 0o755);
  };
  engine.remove = async () => rmSync(join(dir, "engine"), { recursive: true, force: true });
  const events = new EventEmitter();
  const seen = [];
  events.on("thinking", (v) => seen.push(v));
  return Object.assign(new Thinking({ dir, engine, events, models: LIST, look: async () => PC, ...over }), { seen });
}
const alive = (t) => {
  try {
    process.kill(Number(readFileSync(join(t.dir, "started"), "utf8").split(" ")[0]), 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (ok) => {
  for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 30));
  assert.ok(ok());
};
async function chosen(local, over = {}) {
  const kept = new Map();
  const keys = { read: async (v) => kept.get(v) ?? null, store: async (v, k) => void kept.set(v, k), clear: async (v) => void kept.delete(v) };
  const base = () => ({ name: "none", warm() {}, stop() {}, ask: async () => ({ ok: true, text: "base" }) });
  const probe = async (vendor, key) => (key.startsWith("good") ? { ok: true, status: 200, models: ["m-1", "m-2"], suggested: "m-1" } : { ok: false, status: 401, message: "Incorrect key" });
  const file = join(mkdtempSync(join(tmpdir(), "choice-")), "model.json");
  const c = await new Chosen({ file, base, shared: { runTool: async () => ({}), recall: () => "", log() {} }, claude: null, local, small: { systemPrompt: "SMALL" }, keys, probe, ...over }).load();
  return Object.assign(c, { kept });
}

test("every model on offer was measured, and says all a person is told", () => {
  for (const m of MODELS.models) {
    for (const k of ["id", "tag", "name", "note", "maker"]) assert.ok(m[k], `${m.id} ${k}`);
    for (const k of ["right", "of", "seconds", "first", "bytes", "memory", "computer"]) assert.ok(m[k] > 0, `${m.id} ${k}`);
    assert.ok(m.right <= m.of);
  }
  assert.ok(MODELS.engine.bytes > 0 && MODELS.engine.disk > 0);
  assert.equal(new Set(MODELS.models.map((m) => m.id)).size, MODELS.models.length);
});

test("what fits: the most able the memory allows, and a reason for the rest", async () => {
  const t = make();
  assert.equal(t.best(PC), "large");
  assert.equal(t.best({ ...PC, memory: 7.7 * GB }), "small", "8 GB is a little less after the hardware's share");
  assert.equal(t.best({ ...PC, memory: 4 * GB }), null);
  assert.match(t.why(t.model("large"), { ...PC, memory: 8 * GB }), /Too little memory: made for 16 GB/);
  assert.match(t.why(t.model("small"), { ...PC, free: 1 * GB }), /Too little space/);
  assert.equal(make({ engine: new Engine({ dir: "/nowhere", parts: 1 }) }).best(PC), null, "no engine to fetch: none is offered");
});

test("a model is fetched with its progress told, then answers, on 127.0.0.1 only; nothing runs before", async () => {
  const t = make();
  const c = await chosen(t);
  assert.equal(existsSync(join(t.dir, "started")), false);
  await assert.rejects(c.pick("local:small"), /not one of the choices/);
  assert.equal(await t.fetch("small"), true);
  assert.deepEqual([t.engine.fetched, t.job, t.trouble], [1, null, null]);
  assert.ok(t.seen.some((v) => v.job?.stage === "engine"));
  assert.ok(t.seen.some((v) => v.job?.stage === "download" && v.job.done > 0 && v.job.total === 1000));
  await c.pick("local:small");
  assert.equal(c.name, "local");
  const r = await c.ask("hello", () => {});
  assert.deepEqual([r.ok, r.text, r.model, r.provider], [true, "No setting fits.", "tiny:1b", "local"]);
  assert.match(readFileSync(join(t.dir, "started"), "utf8"), / 127\.0\.0\.1$/);
  c.fresh();
  assert.ok(alive(t), "a new conversation keeps it running");
  await c.pick("");
  await until(() => !alive(t)); // another choice frees the memory
});

test("the pick outlives a restart, and falls back when the model is gone", async () => {
  const t = make();
  await t.fetch("small");
  const c = await chosen(t);
  await c.pick("local:small");
  assert.equal((await chosen(t, { file: c.file })).view().pick, "local:small");
  rmSync(t.manifest(t.model("small")));
  assert.equal((await chosen(t, { file: c.file })).view().pick, "");
  await c.close();
});

test("another model for one answer: the pick stays, on the disk and after it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "guide-lend-"));
  const file = join(dir, "models.json");
  const asked = [];
  const base = () => ({ name: "auto", stop() {}, ask: async () => (asked.push("auto"), { ok: true, model: "auto-1" }) });
  const chosen = await new Chosen({ file, base, shared: {}, claude: { command: "claude" } }).load();
  await chosen.ask("x");
  const [id] = chosen.choices();
  await chosen.lend(id);
  assert.equal(chosen.name, "claude-cli");
  assert.equal(existsSync(file), false, "nothing is saved");
  chosen.giveBack();
  assert.equal(chosen.name, "auto");
  assert.deepEqual([chosen.view().pick, chosen.view().served], ["", "auto-1"]);
  await assert.rejects(chosen.lend("own"), /not one of the choices/);
  await assert.rejects(chosen.lend("rm -rf"), /not one of the choices/);
  assert.equal(chosen.name, "auto");
  rmSync(dir, { recursive: true });
});

test("a model on this computer that fails is not answered for online", async () => {
  const t = make();
  await t.fetch("small");
  const c = await chosen(t);
  await c.pick("local:small");
  t.rest();
  writeFileSync(join(t.dir, "engine/bin/ollama"), "#!/bin/sh\nexit 1\n");
  const r = await c.ask("hello", () => {});
  assert.equal(r.unavailable, true);
  assert.equal(r.offer, "localModel");
  assert.doesNotMatch(r.text, /did not start/);
});

test("stopping ends the download without a complaint; a cut one says what to do", async () => {
  process.env.FAKE_SLOW = "1";
  const t = make();
  const going = t.fetch("small");
  await until(() => t.job?.done > 0);
  await assert.rejects(t.fetch("large"), /being fetched already/);
  t.stop();
  assert.equal(await going, false);
  assert.deepEqual([t.job, t.trouble], [null, null]);
  t.rest();
  delete process.env.FAKE_SLOW;
  for (const [error, says] of [["unexpected EOF", /goes on from where it was/], ["write: no space left on device", /disk is full/]]) {
    process.env.FAKE_ERROR = error;
    const f = make();
    assert.equal(await f.fetch("small"), false);
    assert.match(f.trouble.message, says);
    f.rest();
  }
  delete process.env.FAKE_ERROR;
});

test("removing the last model gives all of the space back; the engine stays while another needs it", async () => {
  const t = make();
  await t.fetch("small");
  await t.fetch("large");
  await t.remove("small");
  assert.deepEqual([t.ready, t.engine.here], [["large"], true]);
  await t.remove("large");
  assert.deepEqual([t.ready, t.engine.here, existsSync(join(t.dir, "models"))], [[], false, false]);
  await until(() => !alive(t));
});

test("a key is checked again when it is saved, kept in the keyring, and never handed back", async () => {
  const c = await chosen(null);
  await assert.rejects(c.own({ vendor: "openai", key: "bad-key-123", model: "m-1" }), /Incorrect key/);
  await assert.rejects(c.own({ vendor: "openai", key: "good-key-123", model: "other" }), /cannot use that model/);
  assert.equal(c.kept.size, 0);
  await c.own({ vendor: "openai", key: "good-key-123", model: "m-1" });
  assert.ok(!JSON.stringify(c.view()).includes("good-key"));
  assert.ok(!readFileSync(c.file, "utf8").includes("good-key"));
  // An empty field is the key that is there: the model changes without pasting again.
  assert.equal((await c.check("openai", "")).ok, true);
  await c.own({ vendor: "openai", key: "", model: "m-2" });
  assert.deepEqual(c.view().kept, { vendor: "openai", model: "m-2" });
  // It is never tried at another company.
  await assert.rejects(c.check("groq", ""), /paste it again/);
  await c.pick("");
  await c.pick("key:openai:m-1");
  assert.equal(c.view().own.model, "m-1");
  // A second key does not push the first one out: every model of both can be chosen.
  await c.own({ vendor: "groq", key: "good-groq-123", model: "m-1" });
  assert.deepEqual([...c.kept.keys()], ["openai", "groq"]);
  assert.deepEqual(c.choices(), ["key:openai:m-2", "key:openai:m-1", "key:groq:m-1"]);
  const later = await chosen(null, { file: c.file });
  assert.deepEqual([later.view().pick, later.choices().length], ["key:groq:m-1", 3], "it outlives a restart");
  await c.forgetKey("groq");
  assert.deepEqual([[...c.kept.keys()], c.view().pick, c.choices().length], [["openai"], "", 2]);
  await c.forgetKey("openai");
  assert.deepEqual([c.kept.size, c.view().kept, c.view().keys], [0, null, []]);
});

test("the one key from before there was room for several is still there, and still in use", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "choice-")), "model.json");
  writeFileSync(file, JSON.stringify({ pick: "own", own: { vendor: "openai", model: "m-1" } }));
  const c = await chosen(null, { file });
  assert.deepEqual([c.view().pick, c.view().keys, c.name], ["key:openai:m-1", [{ vendor: "openai", models: ["m-1"] }], "own:openai"]);
});

test("free models: signed in once, the proven ones first, and none that costs", async () => {
  const c = await chosen(null);
  const m = (id, cost = 0) => ({ id, input: cost, output: cost });
  await c.free("sk-or-1", [m("a/new:free"), m("b/paid", 1), m("z-ai/glm-5.3:free"), m("nvidia/nemotron-3.5-lightning:free")]);
  assert.deepEqual(c.choices(), ["key:openrouter:nvidia/nemotron-3.5-lightning:free", "key:openrouter:z-ai/glm-5.3:free", "key:openrouter:a/new:free"]);
  assert.deepEqual([c.view().pick, c.kept.get("openrouter"), c.view().instead], [c.choices()[0], "sk-or-1", null]);
  await assert.rejects(c.free("k", [m("b/paid", 1)]), /no free model/);
  // One is gone from the list, another is new; what a person pays for stays.
  await c.add("openrouter", ["b/paid"]);
  await c.pick("key:openrouter:a/new:free");
  await c.freeNow([m("z-ai/glm-5.3:free"), m("c/newer:free")]);
  assert.deepEqual([c.choices(), c.view().pick], [["key:openrouter:z-ai/glm-5.3:free", "key:openrouter:c/newer:free", "key:openrouter:b/paid"], ""]);
  // A key that lies in the keyring already needs no second sign-in; without one nothing is asked.
  const d = await chosen(null);
  assert.equal(await d.hasFree(), false);
  await d.freeNow([m("c/newer:free")]);
  assert.deepEqual(d.choices(), []);
  d.kept.set("openrouter", "sk-or-2");
  assert.equal(await d.hasFree(), true);
  await d.freeNow([m("c/newer:free")]);
  assert.deepEqual([d.choices(), d.view().pick], [["key:openrouter:c/newer:free"], ""]);
});

test("a free model that is overloaded hands over to the next, but never after a word was said", async () => {
  const asked = [];
  const is = (id, r, ev) => ({ ask: async (_, on) => (asked.push(id), ev && on(ev), r), look: async () => id, stop() {} });
  const busy = { ok: false, status: 429, error: "busy" };
  const make = (all) => new Falls(Object.keys(all), (id) => is(id, ...all[id]));
  const f = make({ a: [busy], b: [{ ok: true, text: "Hi", model: "b" }] });
  assert.deepEqual([(await f.ask("x", () => {})).model, await f.look(), asked.splice(0)], ["b", "b", ["a", "b"]]);
  assert.match((await make({ a: [busy], b: [busy] }).ask("x", () => {})).error, /all free models are overloaded/);
  asked.length = 0;
  assert.equal((await make({ a: [busy, { type: "text", text: "Ha" }], b: [{ ok: true }] }).ask("x", () => {})).ok, false);
  assert.equal((await make({ a: [{ ok: false, status: 401, error: "key" }], b: [{ ok: true }] }).ask("x", () => {})).error, "key");
  assert.deepEqual(asked, ["a", "a"]);
});

test("OpenRouter's sign-in: a yes in the browser, and only the answer to this one counts", async () => {
  const got = [];
  const fetchIt = async (url, o) => (got.push([url, JSON.parse(o.body)]), { ok: true, status: 200, json: async () => ({ key: "sk-or-v1-x" }) });
  const open = async (url) => {
    const q = new URL(url).searchParams;
    const back = new URL(q.get("callback_url"));
    assert.equal(back.hostname, "localhost");
    back.hostname = "127.0.0.1";
    assert.equal((await fetch(`${back.origin}/openrouter/guess?code=evil`)).status, 404);
    got.push(q.get("code_challenge"));
    void fetch(`${back}?code=c1`);
  };
  assert.equal(await openRouterKey({ open, fetch: fetchIt }), "sk-or-v1-x");
  const [challenge, [url, body]] = got;
  assert.equal(url, "https://openrouter.ai/api/v1/auth/keys");
  assert.deepEqual([body.code, createHash("sha256").update(body.code_verifier).digest("base64url")], ["c1", challenge]);
});

test("a company that cannot be reached does not make a key wrong", async () => {
  const c = await chosen(null, { probe: async () => ({ ok: false, status: null, models: [] }) });
  await c.own({ vendor: "openai", key: "good-key-123", model: "m-1" });
  assert.equal(c.view().own.model, "m-1");
});

const row = (id, more = {}) => ({ id, name: "Lab: Name", created: 5, context_length: 200000, architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] }, pricing: { prompt: "0.000002", completion: "0.00001" }, supported_parameters: ["tools"], ...more });
test("the price list: dollars a million, only what Virgil can work with, and no price made up", () => {
  const [m, ...rest] = comparable([row("lab/name"), row("lab/name:batch"), row("~lab/latest"), row("lab/no-tools", { supported_parameters: [] }), row("lab/pictures", { architecture: { output_modalities: ["image"] } }), row("lab/depends", { pricing: { prompt: "-1", completion: "-1" } }), row("lab/unsaid", { pricing: {} }), null]);
  assert.deepEqual(rest, []);
  assert.deepEqual(m, { id: "lab/name", name: "Name", maker: "Lab", reads: 200000, input: 2, output: 10, pictures: true, since: 5 });
  assert.equal(comparable([row("lab/name:free", { pricing: { prompt: "0", completion: "0" } })])[0].input, 0);
});

test("the list is asked for once an hour, with nothing about the person, and a failure is said", async () => {
  const asked = [];
  let now = 0;
  const c = new Compare({ now: () => now, get: async (url, init) => (asked.push([url, init]), Response.json({ data: [row("lab/name")] })) });
  await c.list();
  await c.list();
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0][0], asked[0][1].headers, asked[0][1].method, asked[0][1].body], ["https://openrouter.ai/api/v1/models", { accept: "application/json" }, undefined, undefined]);
  now = 61 * 60_000;
  await c.list();
  assert.equal(asked.length, 2);
  await assert.rejects(new Compare({ get: async () => Promise.reject(new Error("offline")) }).list(), /Is this computer online/);
});

test("the choices under an answer are the apps it names", () => {
  const names = (l) => l.map((a) => a.name);
  assert.deepEqual(names(namedIn("Most people take Telegram or Discord. For WhatsApp there is WhatsApp Web, or ZapZap. Element and SimpleX are open.")), ["Telegram", "Discord", "WhatsApp Web", "ZapZap", "Element", "SimpleX Chat"]);
  assert.deepEqual(names(namedIn("WhatsApp has no app of its own here.")), ["WhatsApp Web"]);
  assert.deepEqual(namedIn("no signal, and a bit of slack in a brave new element"), []);
  const looked = [{ name: "Found" }];
  assert.deepEqual(choicesUnder("Here are a few.", looked), looked);
});
