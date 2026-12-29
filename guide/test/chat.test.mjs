// The conversation itself: every word as it is written, all of it remembered,
// and versions, so that nothing asked again takes away what was there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Chats, past, way } from "../server/chats.mjs";
import { AnthropicApi } from "../server/model/anthropic.mjs";
import { OpenAiCompat } from "../server/model/openai-compat.mjs";

const q = (id, content) => ({ id: `u${id}`, role: "user", content });
const a = (id, content) => ({ id: `a${id}`, role: "assistant", content });
const said = (c) => c.messages.map((m) => m.content);

test("versions: an answer tried again and a question in other words stand beside the first", async () => {
  const dir = mkdtempSync(join(tmpdir(), "chat-"));
  const c = new Chats(dir);
  await c.add("x", [q(1, "a name for a cat"), a(1, "Tom")]);
  await c.add("x", [q(2, "another"), a(2, "Felix")]);
  await c.add("x", [a(3, "Misha")], "u2"); // tried again
  let v = await c.view("x");
  assert.deepEqual(said(v), ["a name for a cat", "Tom", "another", "Misha"]);
  assert.deepEqual(v.messages[3].versions, ["a2", "a3"]);
  assert.equal(v.messages[1].versions, undefined);
  await c.add("x", [q(4, "a name for a dog"), a(4, "Rex")], null); // the first question in other words
  v = await c.view("x");
  assert.deepEqual(said(v), ["a name for a dog", "Rex"]);
  assert.deepEqual(v.messages[0].versions, ["u1", "u4"]);
  await c.open("x", "u1"); // back: with the newest of all that followed it
  assert.deepEqual(said(await c.view("x")), ["a name for a cat", "Tom", "another", "Misha"]);
  await c.open("x", "a2");
  assert.deepEqual(said(await c.view("x")), ["a name for a cat", "Tom", "another", "Felix"]);
  await assert.rejects(() => c.open("x", "nothing"), /no such message/);
  assert.equal((await c.get("x")).messages.length, 7, "nothing is lost");
});

test("a conversation from before there were versions opens as it was, doubled ids and all", async () => {
  const dir = mkdtempSync(join(tmpdir(), "chat-"));
  writeFileSync(join(dir, "old.json"), JSON.stringify({ id: "old", title: "t", updatedAt: "2026-12-01", messages: [q(1, "one"), a(1, "two"), q(1, "three"), a(1, "four")] }));
  const c = new Chats(dir);
  assert.deepEqual(said(await c.view("old")), ["one", "two", "three", "four"]);
  await c.add("old", [q(2, "five"), a(2, "six")]);
  assert.deepEqual(way(await c.get("old")).map((m) => m.content), ["one", "two", "three", "four", "five", "six"]);
});

test("what goes along to a model: whole messages, the newest first, beginning with the person", () => {
  const all = [q(1, "x".repeat(50)), a(1, "y".repeat(50)), q(2, "short"), a(2, "also short")];
  assert.deepEqual(past(all, 1000).length, 4);
  assert.deepEqual(past(all, 70), [{ role: "user", content: "short" }, { role: "assistant", content: "also short" }]);
});

/** A provider that writes in pieces cut at the worst places. */
const pieces = (all, size = 7) => ({
  ok: true,
  status: 200,
  headers: new Headers({ "content-type": "text/event-stream; charset=utf-8" }),
  body: (async function* () {
    const bytes = new TextEncoder().encode(all.map((e) => `event: x\ndata: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""));
    for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
  })(),
});
const refused = (message) => ({ ok: false, status: 400, headers: new Headers(), text: async () => JSON.stringify({ error: { message } }) });

test("Anthropic: each word as it is written, and a tool's input put together from its pieces", async () => {
  const sent = [];
  const answers = [
    [
      { type: "message_start", message: {} },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Größer, " } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "gleich." } },
      { type: "content_block_stop", index: 0 },
      { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "t1", name: "preview", input: {} } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"changes":[{"id":"te' } },
      { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: 'xtSize","value":12}]}' } },
      { type: "content_block_stop", index: 1 },
      { type: "message_delta", delta: { stop_reason: "tool_use" } },
    ],
    [
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: " Done." } },
      { type: "message_delta", delta: { stop_reason: "end_turn" } },
    ],
  ];
  const ran = [];
  const m = new AnthropicApi({ model: "m", systemPrompt: "S", key: async () => "k", past: () => [q(1, "before"), a(1, "yes")].map(({ role, content }) => ({ role, content })), runTool: async (n, i) => (ran.push([n, i]), { applied: "x" }), fetch: async (u, o) => (sent.push(JSON.parse(o.body)), pieces(answers.shift())) });
  const heard = [];
  const r = await m.ask("größer", (e) => heard.push(e.type === "text" ? e.text : e.name));
  assert.deepEqual(heard, ["Größer, ", "gleich.", "preview", " Done."]);
  assert.equal(r.text, "Größer, gleich. Done.");
  assert.deepEqual(ran, [["preview", { changes: [{ id: "textSize", value: 12 }] }]]);
  assert.equal(sent[0].stream, true);
  assert.deepEqual(sent[0].messages.map((x) => x.content), ["before", "yes", "größer"]);
  assert.equal(sent[1].messages.at(-1).content[0].tool_use_id, "t1");
});

test("an answer that breaks off says so, and is not taken for whole", async () => {
  const cut = [{ type: "content_block_start", index: 0, content_block: { type: "text", text: "Half" } }];
  const m = new AnthropicApi({ model: "m", systemPrompt: "S", key: async () => "k", runTool: async () => ({}), fetch: async () => pieces(cut) });
  assert.match((await m.ask("x", () => {})).error, /broke off/);
});

test("OpenAI-compatible: words, two calls at once, and settings a thinking model refuses", async () => {
  const sent = [];
  const d = (delta, finish_reason = null) => ({ model: "served", choices: [{ delta, finish_reason }] });
  const answers = [
    () => refused("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."),
    () => refused("Unsupported value: 'temperature' does not support 0.2 with this model."),
    () => pieces([d({ role: "assistant", content: "One " }), d({ content: "moment." }), d({ tool_calls: [{ index: 0, id: "c1", function: { name: "get", arguments: "" } }] }), d({ tool_calls: [{ index: 0, function: { arguments: '{"id":' } }, { index: 1, id: "c2", function: { name: "get", arguments: '{"id":"b"}' } }] }), d({ tool_calls: [{ index: 0, function: { arguments: '"a"}' } }] }), d({}, "tool_calls"), "[DONE]"]),
    () => pieces([d({ content: "Both." }), d({}, "stop"), "[DONE]"]),
  ];
  const ran = [];
  const m = new OpenAiCompat({ model: "m", systemPrompt: "S", key: async () => "k", runTool: async (n, i) => (ran.push(i.id), { ok: 1 }), fetch: async (u, o) => (sent.push(JSON.parse(o.body)), answers.shift()()) });
  const heard = [];
  const r = await m.ask("x", (e) => e.type === "text" && heard.push(e.text));
  assert.equal(r.error, undefined);
  assert.deepEqual(heard, ["One ", "moment.", "Both."]);
  assert.deepEqual(ran, ["a", "b"]);
  assert.equal(r.model, "served");
  assert.ok(sent[2].max_completion_tokens && !("max_tokens" in sent[2]) && !("temperature" in sent[2]));
  assert.deepEqual(sent[3].messages.slice(-2).map((x) => x.tool_call_id), ["c1", "c2"]);
});

test("the service: words come one by one, all is remembered, and asking again leaves no double", { timeout: 60_000 }, async (t) => {
  const got = [];
  const ai = createServer((req, res) => {
    let all = "";
    req.on("data", (b) => (all += b)).on("end", async () => {
      if (!/completions/.test(req.url)) return res.end("{}");
      const body = JSON.parse(all);
      got.push(body.messages.filter((m) => m.role !== "system").map((m) => (typeof m.content === "string" ? m.content : m.content.map((c) => c.text).join(""))));
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (const w of ["Answer ", `${got.length}`, "."]) {
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`);
        await new Promise((r) => setTimeout(r, 40));
      }
      res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise((r) => ai.listen(0, "127.0.0.1", r));
  const dir = mkdtempSync(join(tmpdir(), "guide-chat-"));
  const run = join(dir, "run");
  mkdirSync(run, { mode: 0o700 });
  // Another AI to ask: a stand-in for the person's Claude Code.
  writeFileSync(
    join(dir, "claude"),
    `#!${process.execPath}
if (process.argv[2] === "auth") {
  console.log(JSON.stringify({ loggedIn: true, authMethod: "claude.ai" }));
  process.exit(0);
}
require("readline").createInterface({ input: process.stdin }).on("line", () => {
  console.log(JSON.stringify({ type: "system", subtype: "init", apiKeySource: "none", model: "claude-opus-5-6" }));
  console.log(JSON.stringify({ type: "result", result: "From the other one.", is_error: false }));
});
`,
    { mode: 0o755 },
  );
  const service = spawn(process.execPath, [new URL("../server/main.mjs", import.meta.url).pathname, "serve"], {
    stdio: "ignore",
    env: { HOME: dir, PATH: dir, XDG_RUNTIME_DIR: run, DBUS_SESSION_BUS_ADDRESS: "unix:path=/nonexistent", TLONIX_GUIDE_PORT: String(20000 + ((process.pid + 7) % 20000)), TLONIX_GUIDE_PROVIDER: "openai-compat", TLONIX_GUIDE_MODEL: "m", TLONIX_GUIDE_CLAUDE: join(dir, "claude"), TLONIX_GUIDE_OPENAI_URL: `http://127.0.0.1:${ai.address().port}/v1` },
  });
  t.after(() => (service.kill("SIGKILL"), ai.closeAllConnections(), ai.close(), rmSync(dir, { recursive: true, force: true })));
  const socketPath = join(run, "tlonix-guide", "guide.sock");
  for (let i = 0; !existsSync(socketPath) && i < 800; i++) await new Promise((r) => setTimeout(r, 50));
  const token = readFileSync(join(run, "tlonix-guide", "token"), "utf8").trim();
  const call = (method, path, body) =>
    new Promise((done, fail) => {
      const req = request({ socketPath, path, method, headers: { host: "localhost", "content-type": "application/json", "x-guide-token": token } }, (res) => {
        const parts = [];
        res.on("data", (d) => parts.push(String(d))).on("end", () => done(parts));
      });
      req.on("error", fail);
      req.end(body && JSON.stringify(body));
    });
  const ask = (body) => call("POST", "/api/ask", { chat: "c1", ...body });
  const shown = async () => JSON.parse((await call("GET", "/api/chat?id=c1")).join("")).chat.messages.map((m) => [m.id, m.content, ...(m.versions ? [m.versions.length] : [])]);

  const first = await ask({ text: "Tell me about lighthouses", id: "1" });
  assert.ok(first.filter((p) => /event: text/.test(p)).length >= 3, "each word is sent on as it comes");
  await ask({ text: "And who lived there", id: "2" });
  assert.deepEqual(got[1], ["Tell me about lighthouses", "Answer 1.", "And who lived there"]);
  await ask({ text: "And who lived there", id: "3", again: "u2" });
  assert.deepEqual(got[2], got[1], "asked anew, without the answer it replaces");
  assert.deepEqual(await shown(), [["u1", "Tell me about lighthouses"], ["a1", "Answer 1."], ["u2", "And who lived there"], ["a3", "Answer 3.", 2]]);
  await ask({ text: "Tell me about windmills", id: "4", after: null });
  assert.deepEqual(got[3], ["Tell me about windmills"]);
  assert.deepEqual(await shown(), [["u4", "Tell me about windmills", 2], ["a4", "Answer 4."]]);
  await call("POST", "/api/chat/version", { id: "c1", message: "u1" });
  assert.equal((await shown()).length, 4);
  await ask({ text: "How tall were they", id: "5" });
  assert.deepEqual(got[4], ["Tell me about lighthouses", "Answer 1.", "And who lived there", "Answer 3.", "How tall were they"]);
  // The first answer failed and nothing was kept: tried twice, the question is there once.
  await ask({ text: "And what do they cost", id: "7", again: "u6" });
  await ask({ text: "And what do they cost", id: "8", again: "u6" });
  assert.deepEqual((await shown()).slice(-2), [["u6", "And what do they cost"], ["a8", "Answer 7.", 2]]);
  // The same question to another AI: a version beside the others, and the next question is for the first one again.
  const { choices, pick } = JSON.parse((await call("GET", "/api/models")).join(""));
  assert.ok(choices.length);
  await ask({ text: "And what do they cost", id: "9", again: "u6", other: choices[0] });
  assert.deepEqual((await shown()).at(-1), ["a9", "From the other one.", 3]);
  const last = JSON.parse((await call("GET", "/api/chat?id=c1")).join("")).chat.messages.at(-1);
  assert.equal(last.model, "claude-opus-5-6");
  // Pinned, and still after the next words in it.
  await call("POST", "/api/chat/pin", { id: "c1", pinned: true });
  assert.match((await ask({ text: "Hm", id: "10", other: "nobody" })).join(""), /not one of the choices/);
  await ask({ text: "And now", id: "11" });
  assert.equal((await shown()).at(-1)[1], "Answer 8.");
  const list = async () => JSON.parse((await call("GET", "/api/chats")).join("")).chats;
  assert.equal((await list())[0].pinned, true);
  await call("POST", "/api/chat/pin", { id: "c1", pinned: false });
  assert.equal("pinned" in (await list())[0], false);
  assert.equal(JSON.parse((await call("GET", "/api/models")).join("")).pick, pick);
});

test("a conversation is found by what was said in it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "virgil-find-"));
  const chats = new Chats(dir);
  await chats.add("one", [{ id: "u1", role: "user", content: "why is it slow?" }, { id: "a1", role: "assistant", content: "The browser holds 40 tabs. Caf\u00e9 first." }]);
  await chats.add("two", [{ id: "u1", role: "user", content: "play some jazz" }, { id: "a1", role: "assistant", content: "Playing." }]);
  assert.deepEqual(await chats.holding("TABS slow"), ["one"]);
  assert.deepEqual(await chats.holding("cafe"), ["one"]);
  assert.deepEqual(await chats.holding("tabs jazz"), [], "all words, in one conversation");
  assert.deepEqual(await chats.holding("  "), []);
  rmSync(dir, { recursive: true, force: true });
});

test("a chat is called by what was wanted, and a name the person gives it stays whole", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "virgil-title-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const chats = new Chats(dir);
  const title = async (id) => (await chats.list()).find((c) => c.id === id).title;
  await chats.add("one", [{ id: "u1", role: "user", content: "Hey Virgil, can you please play some jazz?" }, { id: "a1", role: "assistant", content: "Playing." }]);
  assert.equal(await title("one"), "Play some jazz");
  const own = "Hey, please keep this name exactly as I wrote it, even though it is long";
  await chats.name("one", `  ${own} `);
  await chats.add("one", [{ id: "u2", role: "user", content: "and louder" }, { id: "a2", role: "assistant", content: "Louder." }]);
  assert.equal(await title("one"), own);
  await chats.add("two", [{ id: "u1", role: "user", content: "" }, { id: "a1", role: "assistant", content: "A picture of a cat." }]);
  assert.equal(await title("two"), "New chat");
});
