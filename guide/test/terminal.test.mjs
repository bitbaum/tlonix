// One terminal is enough: a tab in the one that is open, or a window when none is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openThing } from "../server/open.mjs";
import { openHand } from "../server/programs.mjs";
import { tabInOpenTerminal } from "../server/terminal.mjs";

const LIST = "old-one [Created 8days ago] (EXITED - attach to resurrect)\nnice-tiger [Created 2h ago] \nkind-piano [Created 1h ago] (current)\n";
const desk = (captions, list = LIST) => {
  const ran = [];
  return { ran, run: async (cmd, args) => (ran.push(args.join(" ")), list), ask: async (_, args) => (args ? void ran.push(`front ${args.id}`) : captions.map((caption, i) => ({ id: String(i), caption }))) };
};

test("the terminal on top gets the tab and comes to the front", async () => {
  const d = desk(["nice-tiger | ~", "Mail", "kind-piano | notes", "Browser"]);
  assert.equal(await tabInOpenTerminal(d), true);
  assert.deepEqual(d.ran.slice(1), ["--session kind-piano action new-tab", "front 2"]);
});

test("none on the desktop, an ended session or another terminal: a window", async () => {
  for (const c of [["Mail"], ["old-one | ~"], ["nice-tigers"]]) assert.equal(await tabInOpenTerminal(desk(c)), false, c[0]);
  assert.equal(await tabInOpenTerminal({ run: async () => { throw new Error("no zellij"); }, ask: async () => [] }), false);
});

test("only a terminal is opened that way, and undo closes nothing of theirs", async () => {
  let tabs = 0;
  const tab = async () => (tabs++, true);
  assert.deepEqual(await openThing({ kind: "app", name: "Terminal", file: "/x/tlonix-terminal.desktop" }, { tab }), { opened: "Terminal", tab: true });
  assert.equal(tabs, 1);
  const p = { do: { found: { kind: "app", file: "/x/tlonix-terminal.desktop" } }, was: { windows: [] } };
  await openHand({ ask: async () => [], open: async () => ({ tab: true }) }).go(p);
  assert.equal(p.back, "none");
  assert.equal(p.window, undefined);
});
