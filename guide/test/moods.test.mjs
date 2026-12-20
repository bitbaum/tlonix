// Moods: a wish in everyday words that sets several things at once, with no
// model. And one rule about keeping, said the same way everywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalogue } from "../server/catalogue.mjs";
import { drivers } from "../server/drivers.mjs";
import { applyMood, loadMoods } from "../server/moods.mjs";
import { State } from "../server/state.mjs";
import { match } from "../shared/match.mjs";
import { checkMoods, confidentMood, describe, LEVEL_STEP, matchMoods, resolve } from "../shared/moods.mjs";

const real = loadCatalogue();
const moods = loadMoods(real);

/** What the window and the service decide for a wish: a mood, or not. */
function moodFor(text) {
  const mh = matchMoods(moods.list, text);
  return confidentMood(mh, match(real.settings, text, { limit: 3 })) ? mh[0].mood.id : null;
}

test("the moods are many, valid against the catalogue, and say what they do", () => {
  assert.ok(moods.list.length >= 38, `${moods.list.length} moods`);
  assert.deepEqual(checkMoods(moods.list, real.byId), []);
  for (const m of moods.list) {
    assert.ok(m.say.length > 3, `${m.id} describes itself`);
    assert.ok(Object.keys(m.changes).length >= 1);
  }
  assert.equal(moods.byId.get("autumn").say, "moon gold accent, The garden of forking paths, warm evening light");
  // A mood naming a setting that does not exist, or a value it does not take, is refused.
  assert.match(checkMoods([{ id: "x", name: "X", synonyms: ["x"], changes: { brightness: 400, nope: 1 } }], real.byId).join(" "), /no setting nope.*|brightness 400 outside/);
});

test("everyday words find the mood, in English and through the language hook", () => {
  const cases = {
    "make it feel like autumn": "autumn",
    autumn: "autumn",
    "dark forest": "dark-forest",
    "cosy evening": "cosy-evening",
    "something cozy": "cosy-evening",
    focus: "focus",
    "something for movie night": "cinema",
    "rainy sunday": "rainy-day",
    "less distracting": "less-distracting",
    "night owl": "night-owl",
    "presentation mode": "presentation",
    "my eyes are tired": "easy-on-the-eyes",
    "a different World": "another-world",
    "warmer in the evening": "warm",
    "I want it calmer": "calmer",
    "Lake of stars": "space",
    "take me to another world": "another-world",
    "make it lighter on this computer": "lighter-desktop",
    "this computer is slow": "lighter-desktop",
    "as light as possible": "lightest-desktop",
    herbst: "autumn",
    "foret sombre": "dark-forest",
    "noche de cine": "cinema",
    "um pouco aconchegante": "cosy-evening",
  };
  for (const [text, id] of Object.entries(cases)) assert.equal(moodFor(text), id, text);
  // A setting named as clearly wins, and words for nothing stay with the model.
  for (const text of ["dark mode", "night light", "louder", "bigger text", "make it look like a submarine"]) assert.equal(moodFor(text), null, text);
});

test("an old computer can be spared: the wallpaper's look is a setting, and two wishes change it", () => {
  const look = real.byId.get("wallpaperLook");
  assert.deepEqual(look.options.map((o) => o.value), ["auto", "full", "calm", "still"]);
  assert.equal(look.driver, "skyLook");
  assert.equal(match(real.settings, "calm wallpaper", { limit: 1 })[0].setting.id, "wallpaperLook");
  assert.deepEqual(resolve(moods.byId.get("lighter-desktop"), real.byId, { wallpaperLook: "auto" }, 1), [{ id: "wallpaperLook", value: "calm" }]);
  assert.deepEqual(resolve(moods.byId.get("lightest-desktop"), real.byId, { wallpaperLook: "full" }, 1), [{ id: "wallpaperLook", value: "still" }]);
  assert.equal(moods.byId.get("lighter-desktop").say, "a calmer wallpaper");
  // The bare word is still about the screen's light.
  assert.equal(moodFor("lighter"), "brighter");
});

test("a mood resolves against what was there; a bit less and a bit more scale the whole bundle", () => {
  const m = moods.byId.get("cosy-evening");
  const before = { theme: "light", accent: "#8FA8D8", nightLight: false, nightLightWarmth: 4500, brightness: 80, animationSpeed: 1 };
  const full = Object.fromEntries(resolve(m, real.byId, before, 1).map((c) => [c.id, c.value]));
  assert.deepEqual(full, { theme: "dark", accent: "#E8C07A", nightLight: true, nightLightWarmth: 3000, brightness: 60, animationSpeed: 2 });
  const less = Object.fromEntries(resolve(m, real.byId, before, 1 - LEVEL_STEP).map((c) => [c.id, c.value]));
  assert.equal(less.nightLightWarmth, 3500);
  assert.ok(less.brightness > 60 && less.brightness < 80);
  assert.equal(less.theme, "dark", "a choice stays while the level is above half");
  const least = Object.fromEntries(resolve(m, real.byId, before, LEVEL_STEP).map((c) => [c.id, c.value]));
  assert.equal(least.theme, "light", "below half, a choice is as it was");
  const more = Object.fromEntries(resolve(m, real.byId, before, 1 + LEVEL_STEP).map((c) => [c.id, c.value]));
  assert.ok(more.nightLightWarmth < 3000 && more.brightness < 60);
  // The next World, never "a new one each day" or "only the sky".
  const next = resolve(moods.byId.get("another-world"), real.byId, { world: "lake" }, 1)[0];
  assert.equal(next.id, "world");
  assert.notEqual(next.value, "lake");
  assert.ok(!["auto", "drawn"].includes(next.value));
  assert.equal(describe(moods.byId.get("another-world"), real.byId), "the next World");
});

function fakeState() {
  let live = { theme: "light", accent: "#8FA8D8", world: "lake", nightLight: false, nightLightWarmth: 4500, brightness: 80, animationSpeed: 1, doNotDisturb: false, panelHiding: "none", textSize: 10, volume: 50, scale: 1, cursorSize: 24 };
  drivers.fakeMood = { read: async (s) => live[s.id], apply: async (s, v) => void (live = { ...live, [s.id]: v }) };
  const settings = real.settings.map((s) => ({ ...s, driver: "fakeMood", optionsFrom: undefined }));
  const c = { ...real, settings, byId: new Map(settings.map((s) => [s.id, s])) };
  const home = mkdtempSync(join(tmpdir(), "guide-mood-"));
  const state = new State({ catalogue: c, settingsFile: join(home, "settings.json"), historyFile: join(home, "history.jsonl") });
  return { state, live: () => live };
}

test("applying a mood: one preview, named on the card, quick, kept by its name, undone exactly", async () => {
  const { state, live } = fakeState();
  const t = Date.now();
  const card = await applyMood(state, moods, "autumn");
  assert.ok(Date.now() - t < 300, "well under the 300 ms a wish may take");
  assert.equal(card.mood.name, "Autumn");
  assert.equal(live().world, "forking");
  assert.equal(live().nightLight, true);
  // Another mood puts back what the first changed and it does not.
  await applyMood(state, moods, "focus");
  assert.equal(live().nightLight, false, "autumn's night light is put back");
  assert.equal(live().world, "drawn");
  assert.equal(state.card().mood.id, "focus");
  // A bit less, from what the person had before any mood.
  await applyMood(state, moods, "cosy-evening");
  await applyMood(state, moods, "cosy-evening", 1 - LEVEL_STEP);
  assert.equal(live().nightLightWarmth, 3500);
  const kept = await state.keep();
  assert.match(kept.message, /^Cosy evening: /);
  assert.equal(state.card().mood, null);
  await applyMood(state, moods, "space");
  await state.undoPending();
  assert.equal(live().accent, "#E8C07A", "space's accent is put back to the kept one");
  assert.equal(live().world, "lake");
  assert.equal(state.card().mood, null);
});

test("one rule about keeping, said the same way everywhere: closing the window keeps", () => {
  const files = [
    ...readdirSync(new URL("../ui/", import.meta.url)).filter((f) => /\.(tsx|ts)$/.test(f)).map((f) => new URL(`../ui/${f}`, import.meta.url)),
    new URL("../server/model/prompt.mjs", import.meta.url),
    new URL("../../docs/install.md", import.meta.url),
    new URL("../../distro/README.md", import.meta.url),
  ];
  const contradicts = /nothing (stays|is kept|is saved) (until|unless)|until you keep|closing (the window )?(undoes|discards|throws|puts back)|not kept unless/i;
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    const hit = text.match(contradicts);
    assert.equal(hit, null, `${f.pathname.split("/").slice(-2).join("/")}: "${hit?.[0]}"`);
  }
  assert.match(readFileSync(new URL("../ui/main.tsx", import.meta.url), "utf8"), /Closing the window keeps it/);
  assert.match(readFileSync(new URL("../server/model/prompt.mjs", import.meta.url), "utf8"), /Closing the window keeps them/);
});

test("a mood's settings are applied side by side, except two that write the same file", async () => {
  const { state } = fakeState();
  const order = [];
  const slow = (ms) => ({ read: async () => 0, apply: async (s) => { order.push(`start ${s.id}`); await new Promise((r) => setTimeout(r, ms)); order.push(`end ${s.id}`); } });
  drivers.slowA = slow(120);
  for (const id of ["brightness", "volume", "theme", "accent"]) state.cat.byId.get(id).driver = "slowA";
  // brightness and volume write different places; theme and accent both write the colours.
  state.cat.byId.get("theme").params = { file: "kdeglobals" };
  state.cat.byId.get("accent").params = { file: "kdeglobals" };
  const t = Date.now();
  await state.preview([{ id: "brightness", value: 40 }, { id: "volume", value: 30 }, { id: "theme", value: "dark" }, { id: "accent", value: "#E8C07A" }]);
  const ms = Date.now() - t;
  assert.ok(ms < 330, `side by side: ${ms} ms, not 4 × 120`);
  assert.ok(order.indexOf("end theme") < order.indexOf("start accent"), "the same file, one after the other");
});

test("a setting this computer cannot change is left out of a mood, not the end of it", async () => {
  const { state, live } = fakeState();
  drivers.noBacklight = { read: async () => 80, apply: async () => { throw new Error("no backlight"); } };
  state.cat.byId.get("brightness").driver = "noBacklight";
  const card = await applyMood(state, moods, "night-owl");
  assert.equal(live().theme, "dark");
  assert.deepEqual(card.failed.map((f) => f.id), ["brightness"]);
  assert.ok(!state.pending.has("brightness"));
  // A single slider that cannot move still says so.
  await assert.rejects(() => state.preview([{ id: "brightness", value: 40 }]), /no backlight/);
});

test("a small model's tool call is read kindly: a map of changes, labels for values, a mood in the list", async () => {
  const { runTool } = await import("../server/model/tools.mjs");
  const { state, live } = fakeState();
  const ctx = { state, system: null, catalogue: state.cat, moods };
  const r = await runTool("preview", { changes: { accent: "silver", brightness: "50", nope: 3 } }, ctx);
  assert.equal(live().accent, "#D9D9DE");
  assert.equal(live().brightness, 50);
  assert.match(r.skipped.join(), /nope/);
  await runTool("preview", { changes: [{ id: "mood", value: "space" }] }, ctx);
  assert.equal(state.card().mood.id, "space");
  await assert.rejects(() => runTool("preview", { mood: "submarine" }, ctx), /no mood "submarine"/);
});
