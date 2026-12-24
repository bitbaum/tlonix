import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hush } from "../server/hush.mjs";

const node = (id, kind, more = {}, state = "running") => ({ id, info: { state, props: { "media.class": `Stream/${kind}/Audio`, "object.serial": id + 1000, ...more } } });

async function stand(t, nodes) {
  const dir = await mkdtemp(join(tmpdir(), "hush-"));
  t.after(() => rm(dir, { recursive: true }));
  const vol = { 1: 1, 2: 0.6, 3: 0 };
  const s = { vol, nodes };
  const run = async (cmd, [what, id, v]) => {
    if (cmd === "pw-dump") return JSON.stringify(s.nodes);
    if (what === "get-volume") return `Volume: ${vol[id].toFixed(2)}\n`;
    vol[id] = Number(v);
    return "";
  };
  s.make = () => new Hush({ file: join(dir, "hush.json"), run });
  return s;
}
const two = [node(1, "Output"), node(2, "Output"), node(3, "Output")];

test("what plays goes to a quarter, and back", async (t) => {
  const s = await stand(t, two);
  const h = s.make();
  await h.down();
  assert.deepEqual(s.vol, { 1: 0.25, 2: 0.15, 3: 0 });
  await h.up();
  assert.deepEqual(s.vol, { 1: 1, 2: 0.6, 3: 0 });
  await h.up();
  assert.deepEqual(s.vol, { 1: 1, 2: 0.6, 3: 0 });
});

test("let go at once: still back; killed meanwhile: the next start puts it back", async (t) => {
  const s = await stand(t, two);
  const h = s.make();
  h.down();
  await h.up();
  assert.equal(s.vol[1], 1);
  await h.down();
  await s.make().up();
  assert.deepEqual(s.vol, { 1: 1, 2: 0.6, 3: 0 });
});

test("a volume moved by hand, and a program that is new under an old number, stay", async (t) => {
  const s = await stand(t, two);
  const h = s.make();
  await h.down();
  s.vol[1] = 0.8;
  s.nodes = [two[0], node(2, "Output", { "object.serial": 5 })];
  await h.up();
  assert.deepEqual([s.vol[1], s.vol[2]], [0.8, 0.15]);
});

test("while another program records nothing is touched; our own take and a meter are none", async (t) => {
  const s = await stand(t, [...two, node(9, "Input", { "node.name": "call" })]);
  await s.make().down();
  assert.equal(s.vol[1], 1);
  s.nodes = [...two, node(9, "Input", { "node.name": "virgil-take" }), node(8, "Input", { "node.name": "meter", "stream.capture.sink": "true" })];
  await s.make().down();
  assert.equal(s.vol[1], 0.25);
});

test("the next song of a program that is down: not lower still, and all of it back", async (t) => {
  const song = (id) => node(id, "Output", { "application.name": "Player" });
  const s = await stand(t, [song(1)]);
  const h = s.make();
  await h.down();
  // It ends; the next begins at the volume that was remembered for the program.
  s.nodes = [song(2)];
  s.vol[2] = 0.25;
  await h.down();
  assert.equal(s.vol[2], 0.25);
  s.nodes = [song(3)];
  s.vol[3] = 0.25;
  await h.up();
  assert.equal(s.vol[3], 1);
});

test("a program silent when the talk ends comes back with its own volume later", async (t) => {
  const song = (id) => node(id, "Output", { "application.name": "Player" });
  const s = await stand(t, [song(1)]);
  const h = s.make();
  h.later = 5;
  await h.down();
  s.nodes = [];
  await h.up();
  s.nodes = [song(2)];
  s.vol[2] = 0.25;
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(s.vol[2], 1);
});
