// v0.4: language and region, power and the battery, displays. What a
// machine does not have is not offered; a screen change goes back by itself
// unless someone says keep; and system changes are one typed edit of tlonix.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { direction, match } from "../shared/match.mjs";
import { loadCatalogue, publicView, validate } from "../server/catalogue.mjs";
import { drivers } from "../server/drivers.mjs";
import { State } from "../server/state.mjs";
import { SystemChanges } from "../server/system.mjs";
import { loadMoods } from "../server/moods.mjs";

const cat = loadCatalogue();

test("region, power and displays are in the catalogue, each in its group", () => {
  const groupOf = Object.fromEntries(cat.settings.map((s) => [s.id, s.group]));
  for (const id of ["language", "formats", "dateFormat", "numberFormat", "units", "paperSize"]) assert.equal(groupOf[id], "region", id);
  for (const id of ["battery", "powerProfile", "chargeLimit"]) assert.equal(groupOf[id], "power", id);
  for (const id of ["resolution", "refreshRate", "displayArrangement", "externalBrightness"]) assert.equal(groupOf[id], "displays", id);
  // Each new setting has words in the five languages.
  for (const id of ["language", "formats", "battery", "powerProfile", "chargeLimit", "resolution", "displayArrangement"]) {
    assert.deepEqual(Object.keys(cat.byId.get(id).i18n).sort(), ["de", "es", "fr", "pt"], id);
  }
  // A resolution or a second screen can blank the screen: they wait for "keep".
  for (const id of ["resolution", "refreshRate", "displayArrangement"]) assert.equal(cat.byId.get(id).confirm, 15, id);
  assert.throws(() => validate(cat.byId.get("battery"), "full"), /can only be read/);
  assert.equal(validate(cat.byId.get("chargeLimit"), 82), 80);
  assert.throws(() => validate(cat.byId.get("chargeLimit"), 40));
});

test("everyday words, in five languages, find them", () => {
  const top = (q) => match(cat.settings, q)[0]?.setting.id;
  assert.equal(top("power saver"), "powerProfile");
  assert.equal(top("Energiemodus"), "powerProfile");
  assert.equal(top("protect the battery"), "chargeLimit");
  assert.equal(top("Ladegrenze"), "chargeLimit");
  assert.equal(top("how much battery is left"), "battery");
  assert.equal(top("bateria"), "battery");
  assert.equal(top("resolution"), "resolution");
  assert.equal(top("monitor on the left"), "displayArrangement");
  assert.equal(top("zweiter Bildschirm links"), "displayArrangement");
  assert.equal(top("monitor brightness"), "externalBrightness");
  assert.equal(top("24 hour clock"), "dateFormat");
  assert.equal(top("a4"), "paperSize");
  assert.equal(top("auf deutsch"), "language");
  assert.equal(top("langue"), "language");
  assert.equal(top("Datumsformat"), "dateFormat");
  // What whisper wrote down from a German sentence, and older settings in other languages.
  assert.equal(top("Mach den Bildschirm etwas heller"), "brightness");
  assert.equal(direction("Mach den Bildschirm etwas heller"), 1);
  assert.equal(top("die Schrift größer"), "textSize");
  assert.equal(direction("die Schrift größer"), 1);
  assert.equal(top("dunkler Modus"), "theme");
  assert.equal(top("plus fort"), "volume");
  assert.equal(top("modo oscuro"), "theme");
  assert.equal(top("mais alto"), "volume");
  assert.equal(direction("leiser"), -1);
});

test("what this machine does not have is not offered", () => {
  const view = publicView(cat, new Set(["battery", "chargeLimit", "displayArrangement"]));
  const ids = new Set(view.map((s) => s.id));
  assert.ok(!ids.has("battery") && !ids.has("chargeLimit") && !ids.has("displayArrangement"));
  assert.ok(ids.has("powerProfile"));
  assert.ok(view.every((s) => !("driver" in s) && !("params" in s) && !("i18n" in s)));
});

function screenState() {
  let live = { resolution: "1920x1080", powerProfile: "balanced", textSize: 10 };
  drivers.fakeScreen = { read: async (s) => live[s.id], apply: async (s, v) => void (live = { ...live, [s.id]: v }), available: async (s) => s.id !== "battery" };
  const settings = cat.settings.map((s) => ({ ...s, driver: "fakeScreen", optionsFrom: undefined, options: s.id === "resolution" ? [{ value: "1920x1080", label: "1920 × 1080" }, { value: "1280x720", label: "1280 × 720" }] : s.options }));
  const c = { ...cat, settings, byId: new Map(settings.map((s) => [s.id, s])) };
  const home = mkdtempSync(join(tmpdir(), "guide-screen-"));
  const state = new State({ catalogue: c, settingsFile: join(home, "settings.json"), historyFile: join(home, "history.jsonl") });
  return { state, c, live: () => live };
}

test("a display change goes back by itself unless kept; closing the window does not keep it", async () => {
  const { state, c, live } = screenState();
  c.byId.get("resolution").confirm = 1; // seconds, for the test
  await state.preview([{ id: "resolution", value: "1280x720" }, { id: "powerProfile", value: "power-saver" }]);
  const card = state.card();
  assert.ok(card.items.find((i) => i.id === "resolution").confirmUntil > Date.now());
  assert.equal(card.items.find((i) => i.id === "powerProfile").confirmUntil, undefined);
  // Closing the window keeps the power mode, not the screen.
  await state.keep();
  assert.ok(state.pending.has("resolution"));
  assert.ok(!state.pending.has("powerProfile"));
  for (let i = 0; i < 100 && state.pending.size; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(live().resolution, "1920x1080", "put back after the wait");
  assert.equal(live().powerProfile, "power-saver");
  assert.equal(state.pending.size, 0);
});

test("a display change said yes to stays", async () => {
  const { state, c, live } = screenState();
  c.byId.get("resolution").confirm = 0.15;
  await state.preview([{ id: "resolution", value: "1280x720" }]);
  await state.confirm();
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(live().resolution, "1280x720");
  assert.equal(state.confirming.size, 0);
  assert.equal(state.pending.size, 0);
});

test("missing settings are found by asking each driver", async () => {
  const { state } = screenState();
  const missing = await state.missing();
  assert.deepEqual([...missing], ["battery"]);
});

test("the language and the charge limit are each one edit of tlonix.json", async () => {
  const flake = mkdtempSync(join(tmpdir(), "guide-flake-"));
  writeFileSync(join(flake, "flake.nix"), "{ tlonix.guide.systemSettings = ./tlonix.json; }\n");
  const state = new State({ catalogue: cat, settingsFile: join(flake, "unused.json") });
  const sys = new SystemChanges({ state, flakeDir: flake, host: "tlonix", workDir: join(flake, ".w"), systemFile: "tlonix.json" });
  const lang = await sys.propose({ kind: "language", value: "de_CH.UTF-8" });
  assert.match(lang.sentence, /^Make Deutsch \(Schweiz\) the system language/);
  assert.deepEqual(JSON.parse(sys.get(lang.id).after), { packages: [], language: "de_CH.UTF-8" });
  const limit = await sys.propose({ kind: "chargeLimit", value: 80 });
  assert.match(limit.sentence, /^Stop charging the battery at 80%/);
  assert.deepEqual(JSON.parse(sys.get(limit.id).after), { packages: [], chargeLimit: 80 });
  const print = await sys.propose({ kind: "printing", value: "on" });
  assert.match(print.sentence, /^Let this computer find the printers on your network/);
  assert.deepEqual(JSON.parse(sys.get(print.id).after), { packages: [], printing: true });
  await assert.rejects(() => sys.propose({ kind: "language", value: "xx_XX.UTF-8" }));
});

test("the new moods use only settings the catalogue has", () => {
  const moods = loadMoods(cat);
  for (const id of ["save-battery", "full-power", "swiss", "projector"]) assert.ok(moods.byId.get(id), id);
  assert.equal(moods.byId.get("save-battery").changes.powerProfile, "power-saver");
});
