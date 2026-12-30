// A question is answered, a wish is done, however politely it is said; and what
// a question from a page may not tell the model.
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asks, confident, match } from "../shared/match.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";
import { runTool } from "../server/model/tools.mjs";
import { State } from "../server/state.mjs";

const cat = loadCatalogue(join(dirname(dirname(fileURLToPath(import.meta.url))), "catalogue.json"));

test("questions and wishes, in five languages", () => {
  for (const t of ["is this too loud?", "is bluetooth on?", "What does this do?", "ist es zu hell?", "est-ce trop fort ?", "¿está muy alto?", "o som está alto?"]) assert.equal(asks(t), true, t);
  for (const t of ["bigger text", "can you make it brighter?", "Could you turn it down?", "please can you turn it up?", "kannst du es heller machen?", "peux-tu baisser le son ?", "¿puedes subir el volumen?", "pode aumentar o som?", "bluetooth"]) assert.equal(asks(t), false, t);
});

test("a question from a page: no network's, device's or picture's name reaches the model", async () => {
  const state = { setting: (id) => cat.byId.get(id), read: async () => "Anna's WH-1000XM4", options: async () => [{ value: "x", label: "Anna's WH-1000XM4" }] };
  const read = (id, namesStay) => runTool("read_setting", { id }, { state, catalogue: cat, namesStay: () => namesStay });
  for (const id of ["wifi", "audioOutput", "wallpaperStill", "bluetooth"]) assert.doesNotMatch(JSON.stringify(await read(id, true)), /Anna/, id);
  assert.match(JSON.stringify(await read("audioOutput", false)), /Anna/, "a wish may need them");
});

test("at login the volume, the light and the quiet stay as they were left", async () => {
  const tried = [];
  const s = new State({ catalogue: cat });
  s.check = async (id) => (tried.push(id), Promise.reject(new Error("only seen")));
  const data = { settings: { volume: 80, brightness: 50, doNotDisturb: true, bluetooth: true, textSize: 12 } };
  await s.applyFile(data, { start: true });
  assert.deepEqual(tried, ["textSize"]);
  await s.applyFile(data);
  assert.equal(tried.length, 6, "asked for by a person, all of it is set");
});

test("a setting's whole name is enough, whatever stands around it", () => {
  for (const [t, id] of [["turn on night light", "nightLight"], ["night light off", "nightLight"], ["turn off bluetooth", "bluetooth"]]) {
    const found = match(cat.settings, t);
    assert.ok(confident(found) && found[0].setting.id === id, `${t}: ${found.map((f) => `${f.setting.id} ${f.score.toFixed(2)}`)}`);
  }
});
