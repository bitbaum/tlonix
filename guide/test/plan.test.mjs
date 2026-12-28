// A person's own plan comes before a key that pays for each answer, and a
// ChatGPT plan is signed in with in the browser. OpenAI is a small stand-in
// that keeps to what its pages say (read on 2026-12-28).
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChatGpt } from "../server/model/chatgpt.mjs";
import { Chosen } from "../server/model/choice.mjs";
import { ChatGptPlan } from "../server/model/plan.mjs";
import { makeProvider } from "../server/model/provider.mjs";
import { TOOLS } from "../server/model/tools.mjs";
import { planUse, plus } from "../server/model/used.mjs";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (claims, key = privateKey) => {
  const text = `${b64({ alg: "RS256", kid: "k1" })}.${b64(claims)}`;
  return `${text}.${sign("RSA-SHA256", Buffer.from(text), key).toString("base64url")}`;
};
const ALL = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";

async function stand(t) {
  const s = { kept: null, n: 0, refresh: "", sub: "u1", scope: ALL, key: privateKey, asked: [], posts: [], answers: [], revoked: [], refuse: 0 };
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const say = (code, out) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(out));
    if (req.url === "/.well-known/jwks.json") return say(200, { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }] });
    if (req.url === "/api/accounts/oauth/revoke") return s.revoked.push(new URLSearchParams(body).get("token")), res.writeHead(200).end();
    if (req.url === "/api/accounts/oauth/token") {
      const f = Object.fromEntries(new URLSearchParams(body));
      s.posts.push(f);
      if (f.grant_type === "refresh_token" && f.refresh_token !== s.refresh) return say(400, { error: "refresh_token_reused" });
      s.refresh = `r${++s.n}`;
      const id_token = jwt({ iss: s.url, aud: f.client_id, sub: s.sub, nonce: s.nonce ?? s.auth?.get("nonce"), exp: Date.now() / 1000 + 3600, email: "anna@example.com", name: "Anna" }, s.key);
      return say(200, { access_token: `a${s.n}`, refresh_token: s.refresh, expires_in: 3600, scope: s.scope, id_token });
    }
    if (s.refuse-- > 0) return say(401, { detail: "no" });
    if (req.url === "/v1/models") return say(200, { models: [{ slug: "gpt-6.2-sol", display_name: "GPT-6.2 Sol", visibility: "list" }, { slug: "hidden", visibility: "hide" }] });
    s.asked.push({ auth: req.headers.authorization, ...JSON.parse(body) });
    const next = s.answers.shift();
    if (next.status) return say(next.status, next.body);
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const ev of next) res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
    res.end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  s.url = `http://127.0.0.1:${server.address().port}`;
  s.keep = { read: async () => s.kept, store: async (x) => void (s.kept = x), clear: async () => void (s.kept = null) };
  s.browser = async (url) => {
    s.auth = new URL(url).searchParams;
    const back = new URL(s.auth.get("redirect_uri"));
    const first = s.auth.get("client_id") === "dynamic_agent_client";
    for (const [k, v] of Object.entries(s.answer ?? { code: "c", ...(first ? { client_id: "oaiapp_1" } : {}) })) back.searchParams.set(k, v);
    back.searchParams.set("state", s.auth.get("state"));
    await fetch(back);
  };
  s.make = () => new ChatGpt({ open: (u) => void s.browser(u), keep: s.keep, issuer: s.url, api: `${s.url}/v1` });
  return s;
}
const done = (output, usage = { input_tokens: 100, output_tokens: 10 }) => [...output.map((item, output_index) => ({ type: "response.output_item.done", output_index, item })), { type: "response.completed", response: { model: "gpt-6.2-sol", usage, output: [] } }];
const words = (text) => [{ type: "response.output_text.delta", delta: text }, ...done([{ type: "message", id: "m1", status: "completed", role: "assistant", content: [{ type: "output_text", text }] }])];

test("signing in with ChatGPT: a yes in the browser, checked, and the next time it is short", async (t) => {
  const s = await stand(t);
  const a = s.make();
  assert.deepEqual(await a.signIn(), { signedIn: true, name: "Anna", asking: false });
  const q = Object.fromEntries(s.auth);
  assert.deepEqual([q.client_id, q.agent_name_hint, q.scope, q.resource, q.code_challenge_method], ["dynamic_agent_client", "Virgil", ALL, `${s.url}/v1`, "S256"]);
  assert.match(q.ext_agent_host_id, /^urn:uuid:[0-9a-f-]{36}$/);
  assert.match(q.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  assert.equal(s.posts[0].client_id, "oaiapp_1", "the client of this person, not the door for first sign-ins");
  assert.ok(!/"a1"/.test(s.kept), "no access token is written down");
  assert.deepEqual(await a.models(), [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol" }]);
  // Signed out: ended there too, no token stays, and this computer's number does.
  await a.signOut();
  assert.deepEqual(s.revoked, ["r1"]);
  assert.deepEqual(JSON.parse(s.kept), { client: "oaiapp_1", host: q.ext_agent_host_id, sub: "u1", email: "anna@example.com" });
  const b = s.make();
  assert.equal((await b.view()).signedIn, false);
  await b.signIn();
  assert.deepEqual([s.auth.get("client_id"), s.auth.get("agent_name_hint"), s.auth.get("ext_agent_host_id")], ["oaiapp_1", null, q.ext_agent_host_id]);
  // The next start of the service: refreshed, each new one written down; ended there, ended here.
  const c = s.make();
  assert.equal(await c.token(), "a3");
  assert.equal(JSON.parse(s.kept).refresh, "r3");
  s.refresh = "other";
  c.tokens.clear();
  await assert.rejects(c.token(), /ended at ChatGPT/);
  assert.equal((await c.view()).signedIn, false);
});

test("a sign-in that is not right connects nothing", async (t) => {
  for (const [wrong, says] of [
    [{ answer: { error: "access_denied" } }, /not allowed in the browser/],
    [{ answer: { code: "c" } }, /not completed/],
    [{ key: other.privateKey }, /not signed by OpenAI/],
    [{ nonce: "old" }, /another sign-in/],
    [{ scope: "openid profile" }, /without the permission/],
  ]) {
    const s = Object.assign(await stand(t), wrong);
    const a = s.make();
    await assert.rejects(a.signIn(), says);
    assert.equal((await a.view()).signedIn, false);
    assert.ok(!s.kept?.includes("refresh"), "nothing is kept");
    if (wrong.key || wrong.scope) assert.deepEqual(s.revoked, ["r1"], "what was given is given back");
  }
});

test("on the plan: in OpenAI's form, with his tools and what they drew", async (t) => {
  const s = await stand(t);
  const account = s.make();
  await account.signIn();
  s.answers = [done([{ type: "reasoning", id: "rs", summary: [], encrypted_content: "x" }, { type: "function_call", id: "fc", status: "completed", namespace: "virgil", name: "make_world", call_id: "c1", arguments: '{"name":"A"}' }]), words("There it is.")];
  const ran = [];
  const p = new ChatGptPlan({ account, model: "gpt-6.2-sol", systemPrompt: "SYSTEM", runTool: async (n, a) => (ran.push([n, a]), { id: "my-a", image: [{ mimeType: "image/png", data: "QUJD" }] }) });
  const heard = [];
  const r = await p.ask("a World", (e) => heard.push(e.type), [{ kind: "image", name: "x", mimeType: "image/png", dataBase64: "QQ==" }]);
  assert.deepEqual([r.ok, r.text, r.model, ran, heard], [true, "There it is.", "gpt-6.2-sol", [["make_world", { name: "A" }]], ["tool", "text"]]);
  assert.deepEqual([r.used.in, r.used.out, r.used.plan], [200, 20, true]);
  const [one, two] = s.asked;
  assert.deepEqual([one.store, one.stream, one.instructions, one.auth], [false, true, "SYSTEM", "Bearer a1"]);
  for (const no of ["max_output_tokens", "temperature", "previous_response_id", "metadata", "user"]) assert.ok(!(no in one), no);
  assert.deepEqual([one.tools.length, one.tools[0].type, one.tools[0].tools.length], [1, "namespace", TOOLS.length]);
  assert.deepEqual(one.input[0].content.map((c) => c.type), ["input_text", "input_image"]);
  assert.deepEqual(two.input.map((i) => i.type ?? i.role), ["user", "reasoning", "function_call", "function_call_output"]);
  assert.ok(two.input.every((i) => !("id" in i) && !("status" in i)), "nothing is stored there, so no number of theirs");
  assert.deepEqual(two.input.at(-1).output.map((c) => c.type), ["input_text", "input_image"]);
  s.answers = [words('{"finished":true}')];
  assert.equal((await p.look({ system: "EYES", text: "Which?", images: [{ kind: "image", name: "Draft A:", mimeType: "image/png", dataBase64: "QQ==" }] })).text, '{"finished":true}');
  assert.deepEqual(s.asked.at(-1).input[0].content.map((c) => c.type), ["input_text", "input_image", "input_text"]);
  assert.ok(!s.asked.at(-1).tools);
});

test("a limit is said in plain words, a token that ran out is renewed, a broken answer does not count", async (t) => {
  const s = await stand(t);
  const account = s.make();
  await account.signIn();
  const p = new ChatGptPlan({ account, model: "m", systemPrompt: "S", runTool: async () => ({}), pause: 1 });
  s.answers = [[{ type: "response.output_text.delta", delta: "Half" }, { type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded" } } }]];
  const r = await p.ask("x", () => {});
  assert.deepEqual([r.ok, /used up for now.*chatgpt\.com\/settings\/usage/.test(r.error)], [false, true]);
  s.refuse = 1;
  s.answers = [words("Hello.")];
  assert.equal((await p.ask("x", () => {})).text, "Hello.");
  assert.equal(s.asked.at(-1).auth, "Bearer a2");
  s.answers = [{ status: 503, body: { error: { code: "subscription_sharing_usage_unavailable" } } }, words("Now.")];
  assert.equal((await p.ask("x", () => {})).text, "Now.");
  s.answers = [[{ type: "response.output_text.delta", delta: "Ha" }]];
  assert.match((await p.ask("x", () => {})).error, /broke off/);
});

test("a plan goes before a key that pays; a model on this computer before both", async () => {
  const names = async (plan, url) => {
    const p = makeProvider("auto", { model: "m", openai: { url, model: "x", envKey: "k" }, claude: { command: "claude", plan: async () => plan } });
    return (await p.pick())[0];
  };
  assert.equal(await names("max", "https://openrouter.ai/api/v1"), "claude-cli");
  assert.equal(await names("", "https://openrouter.ai/api/v1"), "openai-compat");
  assert.equal(await names("max", "http://127.0.0.1:8080/v1"), "openai-compat", "that one costs nothing");
});

test("signing in uses the plan at once; with a key, the plan that could do it is named", async () => {
  const kept = new Map();
  const keys = { read: async (v) => kept.get(v) ?? null, store: async (v, k) => void kept.set(v, k), clear: async (v) => void kept.delete(v) };
  const chatgpt = { state: () => ({ signedIn: true, name: "Anna", asking: false }), view: async () => ({ signedIn: true }) };
  const file = join(mkdtempSync(join(tmpdir(), "plan-")), "model.json");
  const make = (claude) => new Chosen({ file, base: () => ({ name: "none", stop() {} }), shared: { log() {} }, claude, chatgpt, keys, probe: async () => ({ ok: true, status: 200, models: ["m"] }), given: [{ kind: "api-key", model: "m", pays: true }, { kind: "claude-cli", model: "" }] }).load();
  const c = await make({ command: "claude", plan: async () => "max" });
  assert.deepEqual(c.view().given.map((g) => g.kind), ["api-key", "claude-cli"]);
  await c.askPlans();
  assert.deepEqual([c.view().claudePlan, c.view().given.map((g) => g.kind), c.view().instead], ["max", ["claude-cli", "api-key"], null]);
  await c.own({ vendor: "anthropic", key: "sk-ant-api03-goodgoodgoodgoodgood", model: "m" });
  assert.equal(c.view().instead, "claude:opus");
  await c.planIn([{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol" }]);
  assert.deepEqual([c.view().pick, c.name, c.view().instead], ["chatgpt:gpt-6.2-sol", "chatgpt", null]);
  await c.pick("key:anthropic:m");
  assert.equal(c.view().instead, "chatgpt:gpt-6.2-sol");
  await c.pick("chatgpt:gpt-6.2-sol");
  assert.equal((await make(null)).view().pick, "chatgpt:gpt-6.2-sol", "it outlives a restart");
  await c.planHas([]);
  assert.deepEqual([c.view().pick, c.choices().some((x) => x.startsWith("chatgpt"))], ["", false]);
});

test("on a plan the work is counted, and never as money that was billed", () => {
  const u = planUse({ input_tokens: 1000, output_tokens: 50, input_tokens_details: { cached_tokens: 400 } }, "a-model-nobody-priced");
  assert.deepEqual(u, { in: 1000, cached: 400, out: 50, usd: null, plan: true });
  assert.equal(plus(u, u).plan, true);
  assert.equal(planUse(null, "x"), null);
});
