// Programs, sound and the radio through the record: Undo closes what Virgil
// opened and nothing else, and brings back the station that was on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Acts } from "../server/acts.mjs";
import { openHand, radioHand, soundHand } from "../server/programs.mjs";
import { Radio } from "../server/radio.mjs";

const record = (hands) => new Acts({ hands, store: { load: async () => [], write: async () => {} } }).open();
const state = (a) => a.parts[0].state;

/** A desktop with one editor open. `opens` says what a started program does to it. */
function desk(opens, { asks = false } = {}) {
  const all = [{ id: "old", app: "org.kde.kate", front: true }];
  const ask = async (body, args) => {
    if (!body.includes("closeWindow")) return structuredClone(all);
    const i = all.findIndex((w) => w.id === args.id);
    if (i >= 0 && !asks) all.splice(i, 1);
  };
  const find = async (name) => (name === "nothing" ? null : { kind: "app", name: "Kate", file: "/x/org.kde.kate.desktop" });
  return { all, hand: openHand({ ask, find, open: async () => opens(all), patience: 400, sure: 100 }) };
}

test("Undo closes the window that came, and not the one that was there", async () => {
  const d = desk((all) => setTimeout(() => all.push({ id: "new", app: "org.kde.kate" }), 50));
  const acts = await record({ open: d.hand });
  assert.equal(state(await acts.do({ parts: [{ hand: "open", do: { name: "kate" } }] })), "done");
  const r = await acts.undo();
  assert.deepEqual(r.left, []);
  assert.deepEqual(d.all.map((w) => w.id), ["old"]);
});

test("a program that was only brought to the front, or a window of an unknown name, is not closed", async () => {
  for (const opens of [() => {}, (all) => all.unshift({ id: "x", app: "something" })]) {
    const d = desk(opens);
    const acts = await record({ open: d.hand });
    assert.equal(state(await acts.do({ parts: [{ hand: "open", do: { name: "kate" } }] })), "done");
    const before = d.all.length;
    assert.ok((await acts.undo()).cannot);
    assert.equal(d.all.length, before);
  }
});

test("no such program, no window, or unsaved work: said, never called done", async () => {
  let acts = await record({ open: desk(() => {}).hand });
  assert.match((await acts.do({ parts: [{ hand: "open", do: { name: "nothing" } }] })).parts[0].error, /no app here called "nothing"/);
  const none = desk((all) => (all.length = 0));
  acts = await record({ open: none.hand });
  assert.match((await acts.do({ parts: [{ hand: "open", do: { name: "kate" } }] })).parts[0].error, /still be starting/);
  const d = desk((all) => all.push({ id: "new", app: "org.kde.kate" }), { asks: true });
  acts = await record({ open: d.hand });
  await acts.do({ parts: [{ hand: "open", do: { name: "kate" } }] });
  const r = await acts.undo();
  assert.match(r.left[0].error, /before it closes/);
  assert.equal(d.all.length, 2);
});

test("sound off is read back, and comes back", async () => {
  let muted = false;
  const run = async (cmd, [what, , v]) => (what === "set-mute" ? void (muted = v === "1") : `Volume: 0.40${muted ? " [MUTED]" : ""}`);
  const acts = await record({ sound: soundHand(run) });
  assert.equal(state(await acts.do({ parts: [{ hand: "sound", do: { to: "off" } }] })), "done");
  assert.equal(state(await acts.do({ parts: [{ hand: "sound", do: { to: "off" } }] })), "same");
  await acts.undo();
  assert.equal(muted, false);
});

test("the station that was on is on again after Undo; silence after silence", async () => {
  const radio = new Radio({ find: async (q) => [1, 2, 3].map((n) => ({ name: `${q} ${n}` })) });
  radio.tune = async () => true;
  const acts = await record({ music: radioHand(radio) });
  const on = async (what) => state(await acts.do({ parts: [{ hand: "music", do: what }] }));
  assert.equal(await on({ do: "stop" }), "failed");
  assert.equal(await on({ play: "jazz" }), "done");
  assert.equal(await on({ do: "next" }), "done");
  assert.equal(radio.status().name, "jazz 2");
  assert.equal(await on({ play: "techno" }), "done");
  await acts.undo();
  assert.equal(radio.status().name, "jazz 2");
  await acts.undo();
  assert.equal(radio.status().name, "jazz 1");
  assert.equal(await on({ do: "stop" }), "done");
  await acts.undo();
  assert.equal(radio.status().name, "jazz 1");
  await acts.undo();
  assert.equal(radio.status().playing, false);
});
