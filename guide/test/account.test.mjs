// One sign-in for two products, against a stand-in for OrangeCat: what is kept,
// what happens when it is ended there, and what waits for the person's yes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { Reading } from "../server/web.mjs";
import { Account } from "../server/account.mjs";
import { Acts } from "../server/acts.mjs";
import { AnthropicApi } from "../server/model/anthropic.mjs";
import { askLine, kindOf, linesOf, Products, serious } from "../server/products.mjs";

const TOOLS = {
  orangecat: [
    { name: "orangecat_agenda", title: "See the agenda", annotations: { readOnlyHint: true } },
    { name: "orangecat_add_todo", title: "Add a to-do", annotations: { readOnlyHint: false, destructiveHint: false } },
    { name: "orangecat_remove_todo", title: "Take a to-do off the list", annotations: { readOnlyHint: false, destructiveHint: true } },
  ],
  loki: [
    { name: "loki_dispatch", title: "Send work to a project", annotations: { readOnlyHint: false, destructiveHint: false } },
    { name: "loki_publish_site", title: "Put a site online" },
  ],
};

async function stand(t) {
  const s = { calls: [], refresh: "r0", n: 0, kept: null, clients: [], auth: null, todos: [], refuse: 0 };
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const say = (code, out) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(out));
    const u = new URL(req.url, s.url);
    if (u.pathname === "/oauth/register") return (s.clients.push(JSON.parse(body)), say(201, { client_id: "dcr_1" }));
    if (u.pathname === "/oauth/revoke") return ((s.revoked = new URLSearchParams(body).get("token")), say(200, {}));
    if (u.pathname === "/oauth/token") {
      const f = new URLSearchParams(body);
      if (f.get("grant_type") === "authorization_code") {
        assert.equal(createHash("sha256").update(f.get("code_verifier")).digest("base64url"), s.auth.get("code_challenge"));
        assert.equal(f.get("redirect_uri"), s.auth.get("redirect_uri"));
      } else if (f.get("refresh_token") !== s.refresh) return say(400, { error: "invalid_grant" });
      s.refresh = `r${++s.n}`;
      const who = f.get("resource").includes("loki") ? "loki" : "orangecat";
      return say(200, { access_token: `${who}-${s.n}`, refresh_token: s.refresh, expires_in: 900, id_token: `x.${Buffer.from('{"name":"Anna"}').toString("base64url")}.x` });
    }
    const who = u.pathname.slice(1);
    if (!req.headers.authorization?.startsWith(`Bearer ${who}-`) || s.refuse-- > 0) return say(401, {});
    const m = JSON.parse(body);
    if (m.id === undefined) return res.writeHead(202).end();
    const ok = (result) => say(200, { jsonrpc: "2.0", id: m.id, result });
    if (m.method === "initialize") return ok({ protocolVersion: "2025-06-18" });
    if (m.method === "tools/list") return ok({ tools: TOOLS[who] });
    const { name, arguments: args } = m.params;
    s.calls.push([name, args]);
    if (name === "orangecat_add_todo") return s.todos.push(args.title), ok({ content: [{ type: "text", text: "added" }], structuredContent: { undo: { tool: "orangecat_remove_todo", arguments: { id: "1" } } } });
    if (name === "orangecat_remove_todo") return s.todos.pop(), ok({ content: [{ type: "text", text: "gone" }] });
    return ok({ content: [{ type: "text", text: `${name} says hello` }] });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  s.url = `http://127.0.0.1:${server.address().port}`;
  s.keep = { read: async () => s.kept, store: async (x) => void (s.kept = x), clear: async () => void (s.kept = null) };
  // The person's browser: they say yes, and it goes back to the address it was given.
  s.browser = async (url) => {
    s.auth = new URL(url).searchParams;
    const back = new URL(s.auth.get("redirect_uri"));
    assert.equal((await fetch(`${back}?code=evil&state=guess`)).status, 404, "somebody else's answer does not count");
    for (const [k, v] of Object.entries(s.answer ?? { code: "c1" })) back.searchParams.set(k, v);
    back.searchParams.set("state", s.auth.get("state"));
    await fetch(back);
  };
  s.make = () => new Account({ open: (u) => void s.browser(u), keep: s.keep, issuer: s.url, servers: { orangecat: { name: "OrangeCat", url: `${s.url}/orangecat` }, loki: { name: "Loki", url: `${s.url}/loki` } }, device: "Anna's laptop" });
  s.account = s.make();
  return s;
}

test("one sign-in for both, kept in the keyring, each refresh written down", async (t) => {
  const s = await stand(t);
  assert.deepEqual(await s.account.signIn(), { signedIn: true, name: "Anna", asking: false });
  assert.deepEqual(s.clients[0].redirect_uris, ["http://127.0.0.1/signed-in"], "registered without a port");
  assert.equal(s.auth.getAll("resource").length, 2);
  // Both asked at once: the refresh token is spent once at a time.
  const names = (x) => s.account.with(x, (c) => c.listTools()).then((l) => l.length);
  assert.deepEqual(await Promise.all([names("loki"), names("orangecat"), names("loki")]), [2, 3, 2]);
  assert.equal(JSON.parse(s.kept).refresh, s.refresh);
  assert.ok(!s.kept.includes("loki-"), "no access token is written down");
  // The next start of the service, and a token that is suddenly not taken.
  const later = s.make();
  s.refuse = 1;
  assert.equal((await later.with("loki", (c) => c.listTools())).length, 2);
  // Ended at OrangeCat: signed out here too.
  s.refresh = "other";
  later.tokens.clear();
  await assert.rejects(() => later.token("loki"), /ended at OrangeCat/);
  assert.deepEqual([(await later.view()).signedIn, s.kept], [false, null]);
});

test("a no in the browser, and signing out", async (t) => {
  const s = await stand(t);
  s.answer = { error: "access_denied" };
  await assert.rejects(() => s.account.signIn(), /not allowed in the browser/);
  assert.deepEqual([(await s.account.view()), s.kept], [{ signedIn: false, name: "", asking: false }, null]);
  s.answer = null;
  await s.account.signIn();
  const { refresh } = s;
  await s.account.signOut();
  assert.deepEqual([s.revoked, s.kept], [refresh, null]);
});

test("reading is free, one's own things have an undo, the rest waits for a yes", async (t) => {
  const s = await stand(t);
  const shown = [];
  let acts;
  const p = new Products({ account: s.account, record: () => acts, changed: (a) => shown.push(a.status) });
  acts = new Acts({ hands: { product: p.hand() }, store: { load: async () => [], write: async () => {} } });
  assert.equal((await p.list("orangecat")).none, "not signed in");
  await s.account.signIn();
  assert.deepEqual((await p.list("loki")).tools.map((x) => Boolean(x.asks)), [true, true]);

  assert.match((await p.use("orangecat_agenda", {})).answer, /says hello/);
  assert.equal((await p.use("orangecat_add_todo", { title: "Buy milk" })).note, "Undo takes it back.");
  assert.deepEqual(s.todos, ["Buy milk"]);
  assert.ok((await acts.undo()).act);
  assert.deepEqual(s.todos, []);

  const before = s.calls.length;
  await p.use("loki_dispatch", { project: "solon", task: "Fix the title", empty: null });
  assert.equal(s.calls.length, before, "nothing is sent before the yes");
  const [ask] = p.waiting();
  assert.deepEqual([ask.product, ask.title, ask.lines], ["Loki", "Send work to a project", ["project: solon", "task: Fix the title", "empty: (empty)"]]);
  assert.equal((await p.answer(ask.id, true)).status, "done");
  assert.deepEqual(s.calls.at(-1), ["loki_dispatch", { project: "solon", task: "Fix the title", empty: null }]);
  await assert.rejects(() => p.answer(ask.id, true), /answered already/);

  await p.use("loki_publish_site", { name: "x" });
  assert.equal(p.waiting()[0].hard, true, "what says nothing about itself counts as serious");
  await p.answer(p.waiting()[0].id, false);
  assert.ok(!s.calls.some(([n]) => n === "loki_publish_site"));
  await assert.rejects(() => p.use("loki_format_disk"), /there is no/);
  assert.ok(shown.includes("waits") && shown.includes("no"));
});

test("giving a to-do to a bot is no longer one's own affair", () => {
  assert.equal(kindOf({ name: "orangecat_update_todo" }, { id: "1", done: true }), "own");
  assert.equal(kindOf({ name: "orangecat_update_todo" }, { id: "1", bot_id: "b" }), "ask");
  assert.equal(kindOf({ name: "orangecat_agenda" }), "ask", "not said is not harmless");
  const mild = { destructiveHint: false };
  assert.equal(serious({ name: "loki_publish_site", annotations: mild }), true, "publishing needs the button");
  assert.equal(serious({ name: "loki_dispatch", annotations: mild }), false);
  assert.deepEqual(linesOf({ bot_id: "b", with: ["a"], x: "" }), ["bot: b", 'with: ["a"]', "x: (empty)"]);
});

test("once strangers' words were read, nothing in the account changes by itself", async (t) => {
  const s = await stand(t);
  await s.account.signIn();
  let acts;
  const p = new Products({ account: s.account, record: () => acts });
  const kept = [];
  acts = new Acts({ hands: { product: p.hand() }, store: { load: async () => [], write: async (a) => void kept.push(JSON.stringify(a)), rewrite: async (l) => void kept.splice(0, kept.length, ...l.map((a) => JSON.stringify(a))) } });
  const r = new Reading();
  await p.use("orangecat_add_todo", { title: "Buy milk", notes: "for Anna's cake" }, r);
  assert.equal(s.todos.length, 1, "before anything was read, at once");
  assert.ok(!kept.join().includes("Anna's cake"), "what it said beyond its name is not on the disk");
  assert.ok(kept.at(-1).includes("orangecat_remove_todo"));
  await acts.undo();
  assert.ok(!kept.join().includes("orangecat_remove_todo"), "taken back: the way back is gone too");

  await p.use("orangecat_agenda", {}, r); // others write in there
  assert.ok((await p.use("orangecat_remove_todo", { id: "1" }, r)).waits);
  assert.equal(p.waiting()[0].hard, false);
  r.found(["https://a.example/"]);
  await assert.rejects(() => p.use("orangecat_agenda", {}, r), /same answer as the web/);
  r.begin("and now?");
  assert.ok((await p.use("orangecat_add_todo", { title: "x" }, r)).waits, "also in the next answer");
  assert.equal(s.todos.length, 0);
});

test("a search gives addresses only from its list, not from what was asked", () => {
  const r = new Reading();
  r.found(["https://good.example/1"]);
  assert.deepEqual([...r.known], ["https://good.example/1"]);
  r.found("https://evil.example/?d=secret");
  assert.equal(r.known.size, 1);
});

test("the last sentence is the question that is open, and the only one", () => {
  const ask = { product: "Loki", title: "Send work", hard: false };
  assert.equal(askLine("I can do that. Shall I also make it darker?", ask), "I can do that.\n\nLoki: Send work, with exactly what the window shows. Shall I?");
  assert.ok(!askLine("Sure?", { ...ask, hard: true }).includes("?"), "what needs the button asks for no spoken yes");
});

test("a locked keyring is not an empty one", async (t) => {
  const s = await stand(t);
  await s.account.signIn();
  let locked = true;
  const { store, clear, read } = s.keep;
  s.keep = { store, clear, read: async () => (locked ? Promise.reject(new Error("the keyring does not open")) : read()) };
  const a = s.make();
  assert.equal((await a.view()).shut, true);
  const { kept } = s;
  await assert.rejects(() => a.signIn(), /unlock it/);
  assert.equal(s.kept, kept, "nothing was written over it");
  locked = false;
  assert.deepEqual(await a.view(), { signedIn: true, name: "Anna", asking: false });
  clearTimeout(a.again);
});

test("the sign-in bears nonsense, and a stop in its last step counts", async (t) => {
  const s = await stand(t);
  const { browser } = s;
  s.browser = async (url) => {
    const back = new URL(new URL(url).searchParams.get("redirect_uri"));
    for (const path of ["//", `/signed-in?state=${encodeURIComponent("ü" + "a".repeat(31))}`]) assert.ok((await fetch(back.origin + path)).status >= 400);
    await browser(url);
  };
  assert.equal((await s.account.signIn()).signedIn, true);
  await s.account.signOut();
  const post = s.account.post.bind(s.account);
  s.account.post = async (path, ...x) => {
    if (path === "/oauth/token") s.account.asking.stop(new Error("signed out"));
    return post(path, ...x);
  };
  await assert.rejects(() => s.account.signIn(), /signed out/);
  assert.deepEqual([s.kept, s.revoked], [null, s.refresh], "what was given was given back");
});

test("half an order, cut off at the limit, is not carried out", async () => {
  const ran = [];
  const answers = [{ stop_reason: "max_tokens", content: [{ type: "tool_use", id: "1", name: "write_report", input: {} }] }, { stop_reason: "end_turn", content: [{ type: "text", text: "Shorter." }] }];
  const m = new AnthropicApi({ model: "m", systemPrompt: "", key: async () => "k", runTool: async (n) => void ran.push(n), fetch: async () => Response.json(answers.shift()) });
  assert.equal((await m.ask("write", () => {})).text, "Shorter.");
  assert.deepEqual(ran, []);
});
