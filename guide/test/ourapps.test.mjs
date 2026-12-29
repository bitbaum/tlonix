// The windows of Loki and OrangeCat (server/ourapps.mjs): only what is on the
// list, the exact call a button means, and nothing left for the next person.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openOurs, OurApps } from "../server/ourapps.mjs";
import { ownWindow } from "../server/webapps.mjs";
import { searchApps, WEB_APPS } from "../server/apps.mjs";

async function stand(answer, view = { signedIn: true, name: "Anna" }) {
  const calls = [];
  const file = join(await mkdtemp(join(tmpdir(), "our-")), "talk.json");
  const account = { view: async () => view, with: async (server, work) => work({ callTool: async (name, args) => (calls.push([server, name, args]), await answer(name, args)) }) };
  return { our: new OurApps({ account, file }), calls, file };
}
const ok = (structured, text = "ok") => ({ text, structured });

test("signed out, nothing is asked of the products", async () => {
  const { our, calls } = await stand(() => ok({}), { signedIn: false, name: "" });
  const v = await our.read("loki");
  assert.equal(v.parts, undefined);
  assert.equal(v.account.signedIn, false);
  assert.deepEqual(calls, []);
});

test("one part that fails leaves the others", async () => {
  const { our } = await stand((name) => (name === "loki_sites" ? { isError: true, text: "being updated" } : name === "loki_sessions" ? ok({ strange: 1 }) : ok({ projects: [{ name: "a" }], machines: [{ id: "m1", name: "bitbaum", online: true }], pending: [] })));
  const { parts } = await our.read("loki");
  assert.deepEqual(parts.projects.list, [{ name: "a" }]);
  assert.deepEqual(parts.machines.list, [{ id: "m1", name: "bitbaum", online: true }]);
  assert.equal(parts.sites.error, "being updated");
  assert.match(parts.sessions.error, /does not know/);
});

test("the calendar is read for whole days, also over the change of the clocks", async () => {
  const { our, calls } = await stand(() => ok({ events: [], todos: [], bots: [], waiting: [] }));
  for (const day of [new Date(2027, 2, 26, 15), new Date(2027, 9, 28, 15), new Date(2026, 11, 26, 0, 5)]) {
    our.now = () => day.getTime();
    calls.length = 0;
    await our.read("orangecat");
    const { from, to } = calls.find(([, n]) => n === "orangecat_agenda")[2];
    assert.equal(new Date(from).getHours(), 0);
    assert.equal(new Date(to).getHours(), 0);
    assert.equal(new Date(to).getDate(), new Date(day.getFullYear(), day.getMonth(), day.getDate() + 7).getDate());
  }
});

test("a button is one exact call, and only those on the list", async () => {
  const { our, calls } = await stand(() => ok({}));
  await our.do("loki", "decide", { id: "p1", yes: true });
  await our.do("loki", "work", { project: "bakery", task: "  opening hours ", builder: "local" });
  await our.do("orangecat", "decide", { id: "w1", yes: false });
  await our.do("orangecat", "give", { bot: "b1", todo: "t1", title: "ignored" });
  assert.deepEqual(calls, [
    ["loki", "loki_decide", { action_id: "p1", decision: "approve" }],
    ["loki", "loki_dispatch", { project: "bakery", task: "opening hours" }],
    ["orangecat", "orangecat_decide", { id: "w1", decision: "no" }],
    ["orangecat", "orangecat_give_to_bot", { bot_id: "b1", todo_id: "t1" }],
  ]);
  calls.length = 0;
  for (const [app, act, args] of [["loki", "loki_publish_site", {}], ["loki", "constructor", {}], ["evig", "add", {}], ["__proto__", "add", {}], ["loki", "decide", { id: "p1" }], ["loki", "decide", { id: "p1", yes: "true" }], ["orangecat", "add", { title: "  " }], ["orangecat", "add", { title: "x".repeat(201) }]]) {
    await assert.rejects(our.do(app, act, args), `${app} ${act}`);
  }
  assert.deepEqual(calls, []);
});

test("undo takes back what was done, once, and only by the tools meant for it", async () => {
  let undo = { tool: "orangecat_remove_todo", arguments: { id: "t9" } };
  const { our, calls } = await stand(() => ok({ undo }));
  const { undo: key } = await our.do("orangecat", "add", { title: "Milk" });
  await our.undo(key);
  assert.deepEqual(calls.at(-1), ["orangecat", "orangecat_remove_todo", { id: "t9" }]);
  await assert.rejects(our.undo(key), /cannot be taken back/);
  undo = { tool: "loki_publish_site", arguments: {} };
  assert.equal((await our.do("orangecat", "add", { title: "Milk" })).undo, undefined);
});

test("a yes that came to nothing is not called done", async () => {
  const { our } = await stand(() => ok({ outcome: { ok: false, sentence: "The event could not be made." } }));
  await assert.rejects(our.do("orangecat", "decide", { id: "w1", yes: true }), /could not be made/);
});

test("the conversation with Loki is kept for this person only", async () => {
  const { our, calls, file } = await stand((name, a) => ok(undefined, `about ${a.message}`));
  await our.ask("one");
  await our.ask("two");
  assert.equal(calls[0][2].conversation_id, calls[1][2].conversation_id);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const again = new OurApps({ account: our.account, file });
  assert.deepEqual((await again.chat()).turns.map((t) => t.text), ["one", "about one", "two", "about two"]);
  await again.anew();
  assert.deepEqual((await again.chat()).turns, []);
  await again.ask("three");
  assert.notEqual(calls[2][2].conversation_id, calls[0][2].conversation_id);
});

test("with the Cat and each bot it is the conversation of the website: read there, and not written down here", async () => {
  const bot = "0b7d3c1e-1111-4222-8333-444455556666";
  const waiting = [{ id: "w1", sentence: "Write to Ana", yes_does: "Sends it", asked_by: null, reaches_others: true }];
  const said = { cat: [], [bot]: [{ from: "me", text: "from the website", at: "2026-12-26T09:00:00Z" }, { from: "bot", text: "read there", at: "2026-12-26T09:00:05Z" }] };
  const { our, calls, file } = await stand((name, a) =>
    name === "ask_loki" ? ok(undefined, "built")
    : name === "orangecat_conversation" ? ok({ conversation_id: null, turns: said[a.bot_id ?? "cat"], url: "x" }, "said")
    : ok({ text: `heard ${a.message}`, waiting: a.bot_id ? waiting : [] }, "Your Cat answered."));
  assert.deepEqual(await our.ask("hello", "cat"), { text: "heard hello" });
  assert.deepEqual(await our.ask("write to Ana", bot), { text: "heard write to Ana", waiting });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  assert.deepEqual(calls, [["orangecat", "orangecat_talk", { message: "hello", zone }], ["orangecat", "orangecat_talk", { message: "write to Ana", zone, bot_id: bot }]]);
  await assert.rejects(stat(file), "nothing of it is on this computer");
  assert.deepEqual((await our.turns(bot)).map((t) => [t.role, t.text]), [["user", "from the website"], ["assistant", "read there"]]);
  assert.deepEqual(await our.turns("cat"), []);
  assert.deepEqual(calls.at(-1), ["orangecat", "orangecat_conversation", { limit: 50, zone }]);
  for (const who of ["", "dog", "__proto__", "constructor"]) for (const f of [our.ask("x", who), our.turns(who)]) await assert.rejects(f, /nobody of that name/, who);
  await our.ask("a shop");
  await our.forget();
  await assert.rejects(stat(file));
  assert.deepEqual(await our.turns(), []);
});

test("the conversation with Loki from before the others is still there", async () => {
  const { our, file } = await stand(() => ok());
  await writeFile(file, JSON.stringify({ id: "old", turns: [{ role: "user", text: "hi", at: 1 }] }));
  assert.equal((await our.chat()).id, "old");
});

test("an answer that comes after a new chat was begun is not put into it", async () => {
  let go;
  const { our } = await stand(() => new Promise((r) => (go = () => r(ok(undefined, "late")))));
  const late = our.ask("old");
  while (!go) await new Promise((r) => setImmediate(r));
  await our.anew();
  go();
  await late;
  assert.deepEqual((await our.chat()).turns, []);
});

test("the window opens without its token on the command line", () => {
  let got;
  openOurs("loki", { port: 7717, token: "secret" }, { TLONIX_GUIDE_SHELL: "/x/shell" }, (...a) => ((got = a), { unref() {} }));
  assert.equal(got[0], "/x/shell");
  assert.deepEqual(got[1], ["--own", "tlonix-web-loki", "Loki"]);
  assert.match(got[2].env.TLONIX_GUIDE_URL, /own\.html\?app=loki#t=secret$/);
  assert.deepEqual(ownWindow("orangecat", { TLONIX_GUIDE_SHELL: "/x" }), { cmd: "tlonix-guide", args: ["web", "orangecat"] });
  assert.equal(ownWindow("evig", { TLONIX_GUIDE_SHELL: "/x" }), null);
  assert.equal(ownWindow("loki", {}), null);
});

test("our own apps are not pushed into everyday sentences, and are found when meant", () => {
  const ours = new Set(WEB_APPS.filter((a) => a.category === "bitbaum").map((a) => a.name));
  const found = (q) => searchApps(q, { limit: 3 }).map((a) => a.name).filter((n) => ours.has(n));
  for (const q of ["pay the rent tomorrow", "plan my day", "what does this word mean", "explain this report", "read this article to me", "what is the deadline", "draft a reply to Anna", "build me a table", "any news?", "help after a break-up", "make a group for my family", "write the application", "my cat is ill", "is my cat orange?"]) assert.deepEqual(found(q), [], q);
  for (const [q, name] of [["skiff", "Skif"], ["Cassius", "Causius"], ["orange cat", "OrangeCat"], ["open catbot please", "Catbot"], ["orange", "OrangeCat"], ["explain my lab report", "Diplodoctor"], ["I need legal help", "Causius"], ["buy a used computer", "evig"], ["learn swiss german", "Heidi"], ["my bike was stolen", "Skif"]]) assert.equal(found(q)[0], name, q);
});
