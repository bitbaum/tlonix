// The person's own terminal beside Virgil: placed and put back, read when
// asked, and a line run in a tab of his only after a yes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Beside, hushed } from "../server/beside.mjs";
import { runTool } from "../server/model/tools.mjs";
import { Reading } from "../server/web.mjs";

// Made up, and put together only here: a scanner of this repository looks for the whole thing.
const fake = (...parts) => parts.join("");
const KEY = ["-----BEGIN OPENSSH", " PRIVATE KEY-----\nb3Blb\n-----END OPENSSH", " PRIVATE KEY-----"];

/** A desk with a Zellij in it: panes by id, and a shell that answers. */
function desk({ caption = "calm-fox | ~", phase = "AtPrompt", says = "hello" } = {}) {
  const pane = (id, text, p = phase) => ({ id, is_plugin: false, is_focused: true, pane_cwd: "/home/a/shop", pane_command: "bash", command_state: { phase: p }, text });
  const d = { ran: [], places: [], open: 0, shown: 0, front: 0, panes: [pane(0, "$ half typ")], windows: { terminal: caption ? { id: "t", caption } : null, virgil: true } };
  d.run = async (_, args) => {
    if (args[0] === "list-sessions") return "calm-fox [Created 1h ago] (current)\nold [Created 9days ago] (EXITED - attach to resurrect)\n";
    const [what, ...rest] = args.slice(3);
    const id = Number(/terminal_(\d+)/.exec(rest.join(" "))?.[1]);
    const its = d.panes.find((p) => p.id === id);
    if (what === "list-panes") return JSON.stringify([{ id: 0, is_plugin: true }, ...d.panes]);
    if (what === "list-clients") return `CLIENT_ID ZELLIJ_PANE_ID RUNNING_COMMAND\n1 terminal_${d.front} bash\n`;
    if (what === "dump-screen") return its.text;
    d.ran.push([what, ...rest].join(" "));
    if (what === "new-tab") d.panes.push(pane((d.front = d.panes.length), "$ ", "AtPrompt"));
    if (what === "write-chars") its.text += rest.at(-1);
    if (what === "write") its.text += `\n${says}\n$ `;
    return "";
  };
  d.ask = async (script, args) => {
    if (args.before) return void d.places.push(args.before);
    if (!script.includes("frameGeometry =")) return { ...d.windows };
    return d.windows.terminal && d.windows.virgil ? [{ id: "t", at: [d.places.length, 0, 900, 700], big: false }, { id: "g", at: [50, 50, 700, 700], big: false }] : null;
  };
  d.beside = new Beside({ ask: d.ask, run: d.run, pause: 1, patience: 60, open: async () => (d.open++, (d.windows.terminal = { id: "t", caption: "calm-fox" })), show: async () => (d.shown++, (d.windows.virgil = true)) });
  return d;
}
const yes = async () => true;

test("side by side, and back where they were", async () => {
  const d = desk();
  assert.deepEqual(await d.beside.place(), { placed: true, opened: false });
  const first = d.beside.before;
  await d.beside.place();
  assert.equal(d.beside.before, first, "asked twice: the first places are kept");
  await d.beside.apart();
  assert.deepEqual(d.places, [first]);
  await assert.rejects(d.beside.apart(), /not put side by side/);
  const none = desk({ caption: null });
  none.windows.virgil = false;
  assert.deepEqual(await none.beside.place(), { placed: true, opened: true });
  assert.deepEqual([none.open, none.shown], [1, 1]);
});

test("a line runs in his own tab, in their folder, after a yes; what they half typed is left alone", async () => {
  const d = desk();
  const asked = [];
  const r = await d.beside.type("npm test", async (q) => (asked.push(q), true));
  assert.deepEqual(asked, [{ line: "npm test", folder: "/home/a/shop" }]);
  assert.match(r.text, /hello/);
  assert.equal(d.panes[0].text, "$ half typ");
  assert.deepEqual(d.ran, ["new-tab --name Virgil --cwd /home/a/shop", "write-chars --pane-id terminal_1 npm test", "write --pane-id terminal_1 13"]);
  await d.beside.type("ls", yes);
  assert.equal(d.panes.length, 2, "his tab again");
  d.panes[1].text += "mine now";
  await d.beside.type("ls", yes);
  assert.equal(d.panes.length, 3, "somebody typed in it: a new one");
});

test("no yes, more than one line or hidden letters: nothing is run", async () => {
  const d = desk();
  await assert.rejects(d.beside.type("ls", async () => false), /did not say yes/);
  for (const bad of ["", "ls\nrm -rf ~", "ls\rx", "ls \u202e x", "x\u001b[2J", "a".repeat(601)]) await assert.rejects(d.beside.type(bad, yes), /one line/, JSON.stringify(bad));
  assert.deepEqual(d.ran, []);
});

test("reading says whether something still runs, and hides what looks like a key", async () => {
  const d = desk({ phase: "Running" });
  d.panes[0].text = `$ env\nGITHUB_TOKEN=${fake("ghp", "_abcdefghijklmnop1234")}\nHOME=/home/a\n`;
  const r = await d.beside.read();
  assert.equal(r.busy, true);
  assert.match(r.text, /HOME=\/home\/a/);
  assert.doesNotMatch(r.text, /ghp_/);
  for (const s of ['password: "hunter2 x"', "Authorization: Bearer abcdef123456", "postgres://me:geheim@db/x", fake("sk-", "ant-abcdefghijklmnop"), fake(...KEY)]) assert.doesNotMatch(hushed(s), /hunter2|abcdef|geheim|b3Blb/, s);
  assert.equal(hushed("the build failed: 3 tests"), "the build failed: 3 tests");
  await assert.rejects(desk({ caption: "~ : fish" }).beside.read(), /look_at_screen/);
  await assert.rejects(desk({ caption: null }).beside.read(), /no terminal is open/);
});

test("the tool: shut after the web in the same answer, off with the screen, and wary afterwards", async () => {
  const d = desk();
  const reading = new Reading({ lang: "en" });
  const ctx = (more) => ({ beside: d.beside, reading, screen: { enabled: true }, confirm: async (q) => (assert.equal(q.lines[0], "ls"), true), ...more });
  await runTool("terminal", { do: "run", line: "ls" }, ctx());
  assert.equal(reading.strange, true);
  await assert.rejects(runTool("terminal", { do: "read" }, ctx({ screen: { enabled: false } })), /switched off/);
  reading.found(["https://example.org/"]);
  await assert.rejects(runTool("terminal", { do: "run", line: "ls" }, ctx()), /same answer as the web/);
});
