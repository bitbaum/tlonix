// The windows of Loki and OrangeCat on Tlonix (ui/own.tsx): what they show and
// what a press in them does. They hold no web page: the products say what there
// is (MCP, account.mjs) and the window draws it, so all of ours work alike and
// share one sign-in.
//
// The window can ask only for what stands here, by name. A press on a button
// that shows exactly what will happen is the person's yes: nothing here is ever
// called by a model. What the products answer is shown as text, never as HTML.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const DAY = 86_400_000;
const WEEK = 7;
const KEPT = 60; // turns of one conversation
const BOT = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i; // a bot is named by its id

const midnight = (now) => new Date(new Date(now).setHours(0, 0, 0, 0));
const words = (v, most, what) => {
  const s = String(v ?? "").trim();
  if (!s) throw new Error(`${what} is empty`);
  if (s.length > most) throw new Error(`${what} is too long (${most} letters at most)`);
  return s;
};
const id = (v) => words(v, 80, "the id");
const either = (v, yes, no) => (v === true ? yes : v === false ? no : (() => { throw new Error("yes or no"); })());

/** Each app: what it reads (section → tool, and where the answer holds it) and what a button does. */
export const OUR_APPS = {
  loki: {
    name: "Loki",
    site: "https://loki.orangecat.ch",
    reads: {
      projects: { tool: "loki_projects", in: "projects" },
      sessions: { tool: "loki_sessions", in: "sessions" },
      machines: { tool: "loki_machines", in: "machines" },
      sites: { tool: "loki_sites", in: "sites" },
      waiting: { tool: "loki_pending_approvals", in: "pending" },
    },
    acts: {
      decide: (a) => ["loki_decide", { action_id: id(a.id), decision: either(a.yes, "approve", "reject") }],
      work: (a) => ["loki_dispatch", { project: words(a.project, 80, "the project"), task: words(a.task, 4000, "the work") }],
      site: (a) => ["loki_build_site", { name: words(a.name, 80, "the name"), words: words(a.words, 4000, "what it is about") }],
      move: (a) => [
        "loki_move_work",
        {
          session: words(a.session, 120, "the session"),
          ...(a.targetMachine ? { target_machine: words(a.targetMachine, 120, "the machine") } : {}),
          ...(a.targetChannel === "cloud" || a.targetChannel === "local" ? { target_channel: a.targetChannel } : {}),
          ...(a.sourceChannel === "cloud" || a.sourceChannel === "local" ? { source_channel: a.sourceChannel } : {}),
        },
      ],
    },
  },
  orangecat: {
    name: "OrangeCat",
    site: "https://orangecat.ch",
    reads: {
      events: { tool: "orangecat_agenda", in: "events", args: (now) => ({ from: midnight(now).toISOString(), to: midnight(midnight(now).getTime() + WEEK * DAY + DAY / 2).toISOString() }) },
      todos: { tool: "orangecat_todos", in: "todos", args: () => ({ limit: 50 }) },
      bots: { tool: "orangecat_bots", in: "bots" },
      waiting: { tool: "orangecat_waiting", in: "waiting" },
    },
    acts: {
      add: (a) => ["orangecat_add_todo", { title: words(a.title, 200, "the to-do") }],
      done: (a) => ["orangecat_update_todo", { id: id(a.id), done: either(a.done, true, false) }],
      give: (a) => ["orangecat_give_to_bot", { bot_id: id(a.bot), ...(a.todo ? { todo_id: id(a.todo) } : { title: words(a.title, 200, "the work") }) }],
      decide: (a) => ["orangecat_decide", { id: id(a.id), decision: either(a.yes, "yes", "no") }],
    },
  },
};
// The way back a product names is taken only if it is one of these.
const BACK = new Set(["orangecat_update_todo", "orangecat_remove_todo"]);

const appOf = (name) => {
  if (!Object.hasOwn(OUR_APPS, name)) throw Object.assign(new Error(`there is no window for "${name}"`), { status: 404 });
  return OUR_APPS[name];
};
export const isOurs = (name) => Object.hasOwn(OUR_APPS, name);

export class OurApps {
  /** file: where the conversations are kept, on this computer only. */
  constructor({ account, file, log = () => {}, now = Date.now }) {
    Object.assign(this, { account, file, log, now });
    this.backs = new Map();
    this.kept = null;
    this.writing = Promise.resolve();
  }

  async call(app, tool, args) {
    const r = await this.account.with(app, (c) => c.callTool(tool, args));
    if (r.isError) throw new Error(r.text.slice(0, 600) || "it did not work");
    return r;
  }

  /** Everything the window shows. One part that cannot be read does not take the others with it. */
  async read(name) {
    const app = appOf(name);
    const who = await this.account.view();
    const base = { app: name, name: app.name, site: app.site, account: who };
    if (!who.signedIn) return base;
    const parts = await Promise.all(
      Object.entries(app.reads).map(async ([part, { tool, in: key, args }]) => {
        try {
          const list = (await this.call(name, tool, args?.(this.now()) ?? {})).structured?.[key];
          if (!Array.isArray(list)) throw new Error(`${app.name} answered in a way this window does not know`);
          return [part, { list }];
        } catch (e) {
          this.log(`${tool}: ${e.message}`);
          return [part, { error: e.message, signedOut: e.signedOut }];
        }
      }),
    );
    // Ended at OrangeCat meanwhile: the window says so, instead of four errors.
    if (parts.some(([, p]) => p.signedOut)) return { ...base, account: await this.account.view() };
    return { ...base, parts: Object.fromEntries(parts), at: this.now() };
  }

  /** What a button does. */
  async do(name, act, args = {}) {
    const app = appOf(name);
    if (!Object.hasOwn(app.acts, act)) throw Object.assign(new Error(`${app.name} has no "${act}" here`), { status: 404 });
    const [tool, input] = app.acts[act](args);
    const r = await this.call(name, tool, input);
    const undo = r.structured?.undo;
    const out = { said: r.text.slice(0, 1200) };
    if (undo && BACK.has(undo.tool)) {
      out.undo = randomBytes(6).toString("hex");
      this.backs.set(out.undo, { name, tool: undo.tool, args: undo.arguments ?? {} });
      if (this.backs.size > 50) this.backs.delete(this.backs.keys().next().value);
    }
    // OrangeCat says it like this when a yes was given and nothing came of it.
    if (r.structured?.outcome?.ok === false) throw new Error(r.structured.outcome.sentence || r.text.slice(0, 600));
    return out;
  }

  async undo(key) {
    const back = this.backs.get(key);
    if (!back) throw new Error("that cannot be taken back any more");
    await this.call(back.name, back.tool, back.args);
    this.backs.delete(key);
    return { undone: true };
  }

  // ── the conversations ──────────────────────────────────────────────────────
  // With the Cat and the person's bots it is the one they have on the website
  // too: OrangeCat holds it, it is read from there, and nothing of it is written
  // down here. The one with Loki is kept here.
  atCat(who) {
    if (who !== "cat" && !BOT.test(who)) throw Object.assign(new Error("there is nobody of that name to talk to"), { status: 404 });
    return { zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(who === "cat" ? {} : { bot_id: who }) };
  }
  /** What was said, oldest first. */
  async turns(who = "loki") {
    if (who === "loki") return (await this.chat()).turns;
    const r = await this.call("orangecat", "orangecat_conversation", { limit: 50, ...this.atCat(who) });
    if (!Array.isArray(r.structured?.turns)) throw new Error("OrangeCat did not say what was said before");
    return r.structured.turns.map((t) => ({ role: t.from === "me" ? "user" : "assistant", text: String(t.text ?? ""), at: Date.parse(t.at) || 0 }));
  }
  async chat() {
    if (!this.kept) {
      const k = await readFile(this.file, "utf8").then(JSON.parse).catch(() => null);
      const loki = k?.loki ?? k;
      this.kept ??= Array.isArray(loki?.turns) ? loki : { id: randomBytes(9).toString("hex"), turns: [] };
    }
    return this.kept;
  }
  async ask(text, who = "loki") {
    const message = words(text, 4000, "the question");
    if (who !== "loki") {
      // Never named: the conversation they are in goes on.
      const { structured } = await this.call("orangecat", "orangecat_talk", { message, ...this.atCat(who) });
      if (!structured?.text) throw new Error("the answer was empty");
      return { text: String(structured.text), ...(Array.isArray(structured.waiting) && structured.waiting.length ? { waiting: structured.waiting } : {}) };
    }
    const talk = await this.chat();
    const said = (await this.call("loki", "ask_loki", { message, conversation_id: talk.id })).text;
    if (!said) throw new Error("the answer was empty");
    const at = this.now();
    // A new conversation may have begun meanwhile: then this one is over.
    if (this.kept === talk) {
      talk.turns.push({ role: "user", text: message, at }, { role: "assistant", text: said, at });
      talk.turns = talk.turns.slice(-KEPT);
      await this.keep();
    }
    return { text: said };
  }
  keep() {
    const kept = this.kept;
    this.writing = this.writing
      .then(async () => {
        if (this.kept !== kept) return;
        await mkdir(dirname(this.file), { recursive: true });
        await writeFile(`${this.file}.new`, JSON.stringify(kept), { mode: 0o600 });
        await rename(`${this.file}.new`, this.file);
      })
      .catch((e) => this.log(`the conversation was not written down: ${e.message}`));
    return this.writing;
  }
  /** The one with Loki, begun anew. */
  anew() {
    this.kept = { id: randomBytes(9).toString("hex"), turns: [] };
    return this.keep();
  }
  /** Signed out: the next person here reads nothing of it. */
  forget() {
    this.kept = null;
    this.backs.clear();
    this.writing = this.writing.then(() => rm(this.file, { force: true })).catch(() => {});
    return this.writing;
  }
}

/** The window: Virgil's own window program in its third shape, with the app's name and icon. */
export function openOurs(name, { port, token }, env = process.env, start = spawn) {
  const app = appOf(name);
  // The address holds the token: through the environment, never the command line.
  const url = `http://127.0.0.1:${port}/own.html?app=${name}#t=${token}`;
  return start(env.TLONIX_GUIDE_SHELL, ["--own", `tlonix-web-${name}`, app.name], { detached: true, stdio: "ignore", env: { ...env, TLONIX_GUIDE_URL: url } }).unref();
}
