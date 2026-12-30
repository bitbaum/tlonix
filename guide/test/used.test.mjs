// What an answer used: counted as each company tells it, never twice, never guessed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AnthropicApi } from "../server/model/anthropic.mjs";
import { ClaudeCli } from "../server/model/claude-cli.mjs";
import { OpenAiCompat } from "../server/model/openai-compat.mjs";
import { anthropicUse, openAiUse, plus } from "../server/model/used.mjs";
import { Spent } from "../server/spent.mjs";

const PNG = { mimeType: "image/png", data: "AAAA" };
async function serve(t, answer) {
  const seen = [];
  const srv = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    seen.push(JSON.parse(body));
    const a = answer(seen.length, seen.at(-1));
    res.statusCode = a.status ?? 200;
    if (a.events) res.setHeader("content-type", "text/event-stream");
    res.end(a.events ? a.events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") : JSON.stringify(a.body));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  t.after(() => srv.close());
  return { url: `http://127.0.0.1:${srv.address().port}`, seen };
}

test("money: the company's own figure, else the published price, else none", () => {
  const a = anthropicUse({ input_tokens: 1e6, cache_read_input_tokens: 1e6, output_tokens: 1e6 }, "claude-haiku-5-5");
  assert.deepEqual([a.in, a.cached, a.out, Number(a.usd.toFixed(4))], [2e6, 1e6, 1e6, 0.61]);
  assert.equal(anthropicUse({ input_tokens: 5 }, "claude-of-tomorrow").usd, null);
  assert.equal(openAiUse({ prompt_tokens: 9, completion_tokens: 1, cost: 0.02 }, "openrouter", "x/y").usd, 0.02);
  assert.equal(openAiUse({ prompt_tokens: 9 }, null, "x").usd, null);
  assert.equal(openAiUse({ prompt_tokens: 9 }, null, "x", true).usd, 0, "a server on this computer");
  assert.equal(plus(a, { in: 1, cached: 0, out: 0, usd: null }).usd, null, "a part nobody knows makes the sum unknown");
  assert.equal(plus(null, a), a);
});

test("your own Anthropic key: every round is counted, and both pictures of a tool arrive", async (t) => {
  const { url, seen } = await serve(t, (n) => ({
    events: [
      { type: "message_start", message: { usage: { input_tokens: 100, output_tokens: 1 } } },
      ...(n === 1 ? [{ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t", name: "make_world", input: {} } }] : [{ type: "content_block_start", index: 0, content_block: { type: "text", text: "There." } }]),
      { type: "message_delta", delta: { stop_reason: n === 1 ? "tool_use" : "end_turn" }, usage: { output_tokens: 50 } },
    ],
  }));
  const a = new AnthropicApi({ model: "claude-haiku-5-5", systemPrompt: "S", runTool: async () => ({ image: [PNG, PNG], id: "x" }), key: async () => "k", url });
  const r = await a.ask("a World", () => {});
  assert.deepEqual([r.used.in, r.used.out], [200, 100]);
  assert.deepEqual(seen[1].messages.at(-1).content[0].content.map((c) => c.type), ["image", "image", "text"]);
});

test("other companies' models see what they drew; one without eyes goes on without, and says so", async (t) => {
  const call = { events: [{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c", function: { name: "make_world", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }, { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.01 } }] };
  const words = { events: [{ choices: [{ delta: { content: "There." }, finish_reason: "stop" }] }, { choices: [], usage: { prompt_tokens: 20, completion_tokens: 5, cost: 0.02 } }] };
  const make = (url) => new OpenAiCompat({ model: "m", systemPrompt: "S", runTool: async () => ({ image: PNG }), envKey: "k", url });
  const sees = await serve(t, (n) => (n === 1 ? call : words));
  const r = await make(sees.url).ask("a World", () => {});
  assert.equal(sees.seen[1].messages.at(-1).content[1].type, "image_url");
  assert.equal(sees.seen[1].messages.at(-1).shown, undefined, "our own mark is not sent");
  assert.equal(r.used.in, 30);
  const blind = await serve(t, (n) => (n === 1 ? call : n === 2 ? { status: 404, body: { error: { message: "No endpoints found that support image input" } } } : words));
  const m = make(blind.url);
  assert.equal((await m.ask("a World", () => {})).ok, true);
  assert.ok(!JSON.stringify(blind.seen[2]).includes("image_url") && /cannot see pictures/.test(blind.seen[2].messages.at(-1).content));
  assert.equal(await m.look({ system: "s", text: "t", images: [] }), null);
});

test("Claude Code tells the sum of its session: each answer is billed once, and a second look by itself", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "claude-"));
  const command = join(dir, "claude");
  writeFileSync(command, `#!${process.execPath}
let n = 0;
require("node:readline").createInterface({ input: process.stdin }).on("line", () => {
  n++;
  console.log(JSON.stringify({ type: "system", subtype: "init", model: "claude-haiku-5-5", apiKeySource: "none" }));
  console.log(JSON.stringify({ type: "result", result: "yes", total_cost_usd: n * 0.25, usage: { input_tokens: 10, output_tokens: 2 } }));
}).on("close", () => process.exit(0));
`);
  chmodSync(command, 0o700);
  const c = new ClaudeCli({ command, systemPrompt: "S", mcp: { script: "x", env: {} }, workDir: join(dir, "w") });
  t.after(() => (c.stop(), clearTimeout(c.idleTimer), rmSync(dir, { recursive: true, force: true })));
  const [a, b] = [await c.ask("one", () => {}), await c.ask("two", () => {})];
  assert.deepEqual([a.used.usd, b.used.usd, b.used.plan, b.used.in], [0.25, 0.25, true, 10]);
  assert.deepEqual(await c.look({ system: "s", text: "t", images: [] }).then((r) => [r.text, r.used.usd]), ["yes", 0.25]);
});

test("the record: by month and model, and a World carries what its sketches used", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "spent-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "s/spent.json");
  let now = new Date("2026-12-26T12:00:00");
  const s = await new Spent({ file, now: () => now }).load();
  const u = (usd) => ({ in: 100, cached: 0, out: 10, usd });
  s.add(u(0.2), { model: "m", sketched: true });
  s.add(u(0.5), { model: "m", worlds: ["my-x"], from: true });
  await s.add(u(null), { model: "other" });
  now = new Date("2027-01-02T12:00:00");
  await s.add(null);
  await s.add(u(1), { model: "m" });
  const v = (await new Spent({ file }).load()).view();
  assert.deepEqual(v.months.map((m) => m.month), ["2027-01", "2026-12"]);
  assert.deepEqual(v.months[1].models.map((m) => [m.model, m.answers, m.usd]), [["m", 2, 0.7], ["other", 1, null]]);
  assert.deepEqual([v.world.id, v.world.usd, v.world.model], ["my-x", 0.7, "m"]);
});
