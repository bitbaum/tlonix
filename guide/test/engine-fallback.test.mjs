import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Chosen } from "../server/model/choice.mjs";
import { CodexCli } from "../server/model/codex-cli.mjs";
import { answerLabel, Cooldowns, Engines, publicAnswer, spokenAnswer, TurnActions } from "../server/model/engines.mjs";
import { classify, resetTime, when } from "../server/model/outof.mjs";
import { makeProvider } from "../server/model/provider.mjs";

const CLAUDE = "You've hit your weekly limit · resets Dec 31";

test("documented and observed provider diagnostics", () => {
  const fixtures = [
    // The operator's Claude Code output, 29 Dec 2026, from the DV-5 brief.
    [{ error: CLAUDE }, "limit"],
    // OpenAI's Codex plugin issue #700 quotes this abridged CLI diagnostic.
    [{ error: "You've hit your usage limit. ... try again at 3:40 PM." }, "limit"],
    // https://platform.claude.com/docs/en/api/rate-limits#reaching-your-spend-cap
    [{ status: 429, detail: '{"type":"rate_limit_error","message":"You have reached your API usage limits:","details":{"error_code":"enforced_spend_limit_reached"}}' }, "credit"],
    // https://platform.claude.com/docs/en/api/errors
    [{ status: 529, code: "overloaded_error" }, "rate"],
    // https://cookbook.openai.com/examples/how_to_handle_rate_limits
    [{ status: 429, code: "insufficient_quota", error: "You exceeded your current quota, please check your plan and billing details." }, "credit"],
    // https://docs.x.ai/developers/rate-limits#ramp-limits
    [{ status: 429, error: "Too Many Requests", code: "slow_down" }, "rate"],
    // https://openrouter.ai/docs/api_reference/limits#handling-429-errors
    [{ status: 429, error: "Rate limit exceeded", code: "rate_limit_exceeded" }, "rate"],
    [{ ok: true, text: CLAUDE }, "limit"],
    [{ ok: true, text: `If you see this message:\n${CLAUDE}\nthen wait.` }, "other"],
    [{ status: 401, error: "Invalid Authentication" }, "other"],
  ];
  for (const [result, kind] of fixtures) assert.equal(classify(result).kind, kind, JSON.stringify(result));
});

test("resets use calendar dates, local wall clocks, explicit zones, epochs and retry hints", () => {
  const now = +new Date(2026, 11, 29, 10, 48);
  assert.equal(resetTime(CLAUDE, null, now), +new Date(2026, 11, 31));
  assert.equal(resetTime(`resets Dec 31,${"\t".repeat(4096)} later`, null, now), +new Date(2026, 11, 31));
  assert.equal(resetTime("resets 3pm", null, now), +new Date(2026, 11, 29, 15));
  assert.equal(resetTime("resets 3pm", null, +new Date(2026, 11, 31, 16)), +new Date(2027, 0, 1, 15));
  assert.equal(resetTime("resets Jan 2", null, now), +new Date(2027, 0, 2));
  const zurich = Date.parse("2026-12-29T14:30:00Z");
  assert.equal(resetTime("resets 3:30pm (Europe/Zurich)", null, Date.parse("2026-12-29T10:00:00Z")), zurich);
  assert.equal(resetTime("You will regain access on 2027-01-01 at 00:00 UTC.", null, now), Date.parse("2027-01-01T00:00:00Z"));
  const at = now + 60_000;
  assert.equal(resetTime("no date", new Headers({ "Retry-After": "60" }), now), at);
  assert.equal(resetTime("", { "Retry-After": new Date(at).toUTCString() }, now), at);
  assert.equal(resetTime("", { "X-RateLimit-Reset": String(at) }, now), at);
  assert.equal(resetTime(`{"resets_at": ${at / 1000}}`, null, now), at);
  assert.equal(resetTime("try again in 2h 5m", null, now), now + 7500_000);
  assert.equal(resetTime("resets 13pm", null, now), null);
  assert.equal(when(+new Date(2026, 11, 31, 7), now), "Thu 07:00");
});

const fake = (ask, available = async () => true) => ({ ask, available, stop() {} });
const success = { ok: true, text: "Here is the answer.", model: "reported-model" };
const router = (rows, extra = {}) => new Engines({ candidates: new Map(rows), cooldowns: new Cooldowns(), ...extra });

test("switches in order, skipping missing engines and the default-off xAI key", async () => {
  const called = [];
  const ask = (id, r = success) => fake(async () => (called.push(id), r));
  const engines = router([
    ["claude-cli", ask("claude", { ok: false, error: CLAUDE })],
    ["codex-cli", fake(async () => assert.fail("not signed in"), async () => false)],
    ["own:xai", ask("xai")],
    ["free", ask("free")],
    ["ollama", ask("ollama")],
  ], { settings: { order: ["ollama", "claude-cli"] }, first: "claude-cli" });
  const result = await engines.ask("my question");
  assert.deepEqual(called, ["claude", "ollama"]);
  assert.match(result.notice, /^Claude Code is out.*so Ollama answered/);
  assert.equal(result.label, "Ollama · on this computer · reported-model");
  const automatic = router([["own:xai", ask("xai")], ["free", ask("free")]]);
  await automatic.ask("next");
  assert.deepEqual(called, ["claude", "ollama", "free"]);
});

test("keeps a known reset across service restarts and retries when it passes", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "resets.json");
  const box = new Cooldowns(file);
  const now = new Date(2026, 11, 29, 10).getTime();
  t.mock.method(Date, "now", () => now);
  const until = now + 3500;
  let tried = 0;
  const claude = fake(async () => ++tried === 1 ? { ok: false, status: 429, headers: { "Retry-After": "3.5" }, detail: "private diagnostic" } : success);
  const rows = [["claude-cli", claude], ["codex-cli", fake(async () => success)]];
  const r = await router(rows, { cooldowns: box }).ask("first");
  assert.equal(r.provider, "codex-cli");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { "claude-cli": until });
  const restored = new Cooldowns(file);
  await restored.load();
  const next = router(rows, { cooldowns: restored });
  assert.equal((await next.ask("second")).provider, "codex-cli");
  assert.equal(tried, 1);
  t.mock.method(Date, "now", () => until);
  assert.equal((await next.ask("third")).provider, "claude-cli");
});

test("Stop during availability or the active answer prevents switching", async () => {
  for (const probing of [true, false]) {
    let entered, finish;
    const began = new Promise((resolve) => (entered = resolve));
    const pause = () => (entered(), new Promise((resolve) => (finish = resolve)));
    const a = fake(probing ? () => assert.fail("stopped before the first answer") : pause, probing ? pause : async () => true);
    const p = router([["claude-cli", a], ["codex-cli", fake(() => assert.fail("stopped before the fallback"))]]);
    const asking = p.ask("question");
    await began;
    p.stop();
    finish(probing ? true : { ok: false, error: CLAUDE });
    assert.equal((await asking).stopped, true);
  }
});

test("waits for effects and supplies a continuation that cannot repeat them", async () => {
  const actions = new TurnActions();
  const applied = [];
  let release;
  const finished = new Promise((resolve) => (release = resolve));
  const first = fake(async () => {
    void actions.run("preview", async () => (await finished, applied.push("changed once")));
    return { ok: false, error: CLAUDE };
  });
  const next = fake(async (text, _event, files, context) => {
    assert.equal(text, "This same question");
    assert.equal(files[0].name, "attached");
    assert.deepEqual(applied, ["changed once"]);
    assert.match(context, /earlier words.*already called these tools.*preview/s);
    assert.match((await actions.run("preview", () => assert.fail("duplicate"))).already, /attempted actions/);
    await actions.run("keep", () => assert.fail("a substitute write"));
    await actions.run("read_setting", () => applied.push("read"));
    return success;
  });
  const p = router([["claude-cli", first], ["codex-cli", next]]);
  const run = p.ask("This same question", undefined, [{ name: "attached" }], "earlier words", actions);
  release();
  assert.equal((await run).provider, "codex-cli");
  assert.deepEqual(applied, ["changed once", "read"]);
});

test("exhausted engines produce a calm Models offer, with no raw diagnostic in text, speech or the wire", async () => {
  const privateLine = CLAUDE + " DEBUG private transport line";
  const logs = [];
  const events = [];
  const p = router([["claude-cli", fake(async (_, event) => {
    event({ type: "text", text: "You've hit" });
    event({ type: "text", text: privateLine.slice(10) });
    return { ok: true, text: privateLine };
  })]], { log: (msg) => logs.push(msg) });
  const r = await p.ask("question", (event) => events.push(event));
  const wire = publicAnswer({ ...r, error: privateLine, detail: privateLine }, r.text);
  assert.match(wire.text, /^Claude Code is out.*Settings by name still work/);
  assert.deepEqual([wire.unavailable, wire.offer], [true, "localModel"]);
  assert.doesNotMatch(JSON.stringify({ events, wire, spoken: spokenAnswer(wire), saved: wire.text }), /DEBUG|weekly limit|resets Dec 31/);
  assert.match(logs.join("\n"), /DEBUG private transport line/);
  assert.equal(answerLabel("codex-cli", "subscription", undefined, false), "Codex · subscription · model not reported · answers only");
});

async function folder(t) {
  const path = await mkdtemp(join(tmpdir(), "guide-engine-test-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

async function program(dir, name, body) {
  const file = join(dir, name);
  await writeFile(file, `#!${process.execPath}\n${body}\n`, { mode: 0o700 });
  return file;
}

const fakeCodex = `
  if (process.argv.includes("status")) {
    if (process.env.OPENAI_API_KEY) process.exit(1);
    console.error("Logged in using ChatGPT");
  } else {
    let words = "";
    process.stdin.on("data", (chunk) => words += chunk);
    process.stdin.on("end", () => {
      if (!process.argv.includes("--ephemeral") || !process.argv.includes("read-only") ||
          !process.argv.includes("shell_tool") || !words.includes("Earlier conversation") ||
          !words.includes("Same question")) process.exit(2);
      console.log(JSON.stringify({ type: "thread.started", thread: { model: "real-codex-model" } }));
      console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: "Codex finished the question." } }));
      console.log(JSON.stringify({ type: "turn.completed" }));
    });
  }`;

for (const mode of ["success text", "process exit"]) {
  test(`pinned and picked Claude switch on ${mode} and keep the question and history`, async (t) => {
    const dir = await folder(t);
    const claude = {
      command: await program(dir, "claude", `
        const line = ${JSON.stringify(CLAUDE)};
        process.stdin.once("data", () => {
          console.log(JSON.stringify({ type: "system", subtype: "init", model: "claude-reported", apiKeySource: "none" }));
          ${mode === "process exit" ? 'console.error(line); process.exit(1);' :
            'console.log(JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: line } } })); console.log(JSON.stringify({ type: "result", is_error: false, result: line }));'}
        });`),
      plan: async () => "pro",
      workDir: join(dir, "claude-work"),
      mcp: { script: "/fake/mcp", env: {} },
    };
    const codex = { command: await program(dir, "codex", fakeCodex), workDir: join(dir, "codex-work") };
    const shared = { recall: () => "Earlier conversation\n", systemPrompt: "Virgil", log: () => {} };
    for (const pick of ["", "claude:opus"]) {
      const file = join(dir, pick ? "picked" : "pinned", "model.json");
      const chosen = await new Chosen({ file, claude, shared, base: () => makeProvider("claude-cli", { claude, codex, ...shared }) }).load();
      t.after(() => chosen.close());
      if (pick) await chosen.pick(pick);
      const events = [];
      const r = await chosen.ask("Same question", (ev) => events.push(ev));
      assert.equal(r.provider, "codex-cli");
      assert.equal(r.text, "Codex finished the question.");
      assert.match(r.notice, /Claude Code is out.*Codex answered/);
      assert.equal(r.label, "Codex · subscription · real-codex-model · answers only");
      assert.equal(chosen.view().served, "real-codex-model");
      assert.doesNotMatch(JSON.stringify(events), /weekly limit/);
    }
  });
}

test("Codex skips an API-key login and returns model not reported when JSONL has no model", async (t) => {
  const dir = await folder(t);
  const command = await program(dir, "codex", fakeCodex.replace("Logged in using ChatGPT", "Logged in using an API key"));
  const p = new CodexCli({ command, workDir: join(dir, "work") });
  assert.equal(await p.available(), false);
  const missing = new CodexCli({ command: join(dir, "missing"), workDir: join(dir, "work") });
  assert.equal(await missing.available(), false);
  const textOnly = await program(dir, "text-only", fakeCodex.replace('thread: { model: "real-codex-model" }', 'thread_id: "example"'));
  const r = await router([["codex-cli", new CodexCli({ command: textOnly, workDir: join(dir, "work"), recall: () => "Earlier conversation" })]]).ask("Same question");
  assert.match(r.label, /model not reported/);
});

test("saved engine order and switching preferences take effect on the next question", async (t) => {
  const dir = await folder(t);
  const file = join(dir, "model.json");
  const used = [];
  const candidate = (id, r = success) => fake(async () => (used.push(id), r));
  const base = () => router([["claude-cli", candidate("Claude", { ok: false, error: CLAUDE })], ["codex-cli", candidate("Codex")]]);
  const make = () => new Chosen({ file, base, shared: {}, claude: null }).load();
  const chosen = await make();
  await chosen.configure({ order: ["codex-cli", "claude-cli"], off: ["own:xai"], switching: true });
  assert.equal((await chosen.ask("question")).provider, "codex-cli");
  assert.equal((await make()).view().engines[0].id, "codex-cli");
  await chosen.configure({ order: ["claude-cli", "codex-cli"], off: ["own:xai"], switching: false });
  assert.equal((await chosen.ask("another question")).unavailable, true);
  assert.deepEqual(used, ["Codex", "Claude"]);
});
