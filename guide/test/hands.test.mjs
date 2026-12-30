// Settings through the record: changed and kept in one go, and put back with
// the settings file as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Acts, fileStore } from "../server/acts.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";
import { settingHand } from "../server/hands.mjs";
import { State } from "../server/state.mjs";

async function stand(t, kept = {}) {
  const dir = await mkdtemp(join(tmpdir(), "hands-"));
  t.after(() => rm(dir, { recursive: true }));
  const settingsFile = join(dir, "settings.json");
  if (Object.keys(kept).length) await writeFile(settingsFile, JSON.stringify({ settings: kept, packages: ["blender"] }));
  const state = new State({ catalogue: loadCatalogue(), settingsFile });
  const is = { textSize: 10, theme: "light", brightness: 80, volume: 40, accent: "#E8C07A" };
  const driver = () => ({
    read: async (s) => is[s.id],
    apply: async (s, v) => void (is[s.id] = s.id === "brightness" ? v - 1 : v), // a screen with steps of its own
  });
  const open = () => new Acts({ hands: { set: settingHand(state, { driver }) }, store: fileStore(join(dir, "acts.jsonl")) }).open();
  const file = async () => JSON.parse(await readFile(settingsFile, "utf8"));
  const set = (...pairs) => ({ parts: pairs.map(([id, to]) => ({ hand: "set", do: { id, to } })) });
  return { is, open, file, set, state };
}

test("said is done and kept, also several at once, and Undo clears the file too", async (t) => {
  const s = await stand(t, { textSize: 10 });
  const acts = await s.open();
  const a = await acts.do(s.set(["textSize", 12], ["theme", "dark"], ["brightness", 40]));
  assert.deepEqual(a.parts.map((p) => p.state), ["done", "done", "done"]);
  assert.deepEqual([s.is.textSize, s.is.theme, s.is.brightness], [12, "dark", 39]);
  const now = await s.file();
  assert.equal(now.settings.textSize, 12);
  assert.equal(now.settings.theme, "dark");
  assert.deepEqual(now.packages, ["blender"]);
  await acts.undo();
  assert.deepEqual([s.is.textSize, s.is.theme], [10, "light"]);
  assert.deepEqual((await s.file()).settings, { textSize: 10 }); // the theme was nobody's choice before
});

test("what is not a value of the setting, or changes the system, is not done", async (t) => {
  const s = await stand(t);
  const acts = await s.open();
  const a = await acts.do(s.set(["textSize", 900], ["theme", "purple"]));
  assert.deepEqual(a.parts.map((p) => p.state), ["failed", "failed"]);
  assert.deepEqual([s.is.textSize, s.is.theme], [10, "light"]);
  assert.equal(acts.newest(), null);
});

test("the list says it as a person would", async (t) => {
  const s = await stand(t);
  const acts = await s.open();
  const a = await acts.do(s.set(["textSize", 12]));
  assert.match(acts.hands.set.says(a.parts[0]), /^Text size 10.* → 12/);
});
