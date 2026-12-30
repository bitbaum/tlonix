// One reader for typed and spoken words, over the real record and the real
// catalogue, on a computer made of numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Acts } from "../server/acts.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";
import { loadMoods } from "../server/moods.mjs";
import { Reader, valueSaid } from "../server/reader.mjs";

const catalogue = loadCatalogue();
const moods = loadMoods(catalogue);

async function stand(start = {}) {
  const is = { textSize: 10, brightness: 50, volume: 40, theme: "light", nightLight: false, nightLightWarmth: 4500, ...start };
  const did = [];
  const set = { see: async (p) => is[p.do.id], now: async (p) => is[p.do.id], aim: (p) => p.do.to, go: async (p) => void (is[p.do.id] = p.do.to), back: async (p) => void (is[p.do.id] = p.was) };
  const other = { see: async () => null, now: async (p) => p.did ?? null, go: async (p) => void did.push((p.did = p.do)), back: async (p) => void (p.did = null) };
  const acts = await new Acts({ hands: { set, window: other, timer: other, alarm: other, open: other, sound: other, music: other, session: other }, store: { load: async () => [], write: async () => {} } }).open();
  const reader = new Reader({ catalogue, moods, acts, read: async (id) => is[id], knows: (n) => n.toLowerCase() === "firefox", window: async () => ({ id: "w1" }) });
  return { is, did, acts, reader };
}

test("a sentence is done while it is being said, and nothing twice", async () => {
  const s = await stand();
  const words = "darker and make the text a bit bigger and timer for two hours and ten minutes".split(" ");
  for (let i = 1; i <= words.length; i++) await s.reader.take(words.slice(0, i).join(" "), { take: "t1", how: "spoken", ended: i === words.length });
  assert.ok(s.is.brightness < 50);
  assert.ok(s.is.textSize > 10);
  assert.deepEqual(s.did, [{ seconds: 7800 }]);
  assert.equal(s.acts.list.length, 3);
  await s.acts.undo({ take: "t1" });
  assert.deepEqual([s.is.brightness, s.is.textSize], [50, 10]);
});

test("more, a bit less and no are about the last thing", async () => {
  const s = await stand();
  await s.reader.take("darker");
  const first = s.is.brightness;
  await s.reader.take("more");
  const second = s.is.brightness;
  assert.ok(second < first);
  await s.reader.take("a bit less");
  assert.ok(s.is.brightness > second && s.is.brightness < 50);
  await s.reader.take("undo");
  assert.equal(s.is.brightness, second);
});

test("warmer switches the night light on first, then goes down in kelvin", async () => {
  const s = await stand();
  await s.reader.take("warmer");
  assert.deepEqual([s.is.nightLight, s.is.nightLightWarmth], [true, 4500]);
  await s.reader.take("warmer");
  assert.ok(s.is.nightLightWarmth < 4500);
});

test("what cannot be taken back waits until the person lets go", async () => {
  const s = await stand();
  const r = await s.reader.take("close this window", { take: "t2", how: "spoken" });
  assert.deepEqual(s.did, []);
  await s.reader.release(r.later, { take: "t2" });
  assert.deepEqual(s.did, [{ to: "close", id: "w1" }]);
});

test("names open their place, values are set, and questions change nothing", async () => {
  const s = await stand();
  const before = structuredClone(s.is);
  for (const [say, page] of [
    ["what can you do?", { page: "help" }],
    ["my models", { page: "models" }],
    ["settings", { page: "settings" }],
    ["blue light filter", { page: "settings", setting: "nightLight" }],
    ["Touchpad off when a mouse is connected", { page: "settings", setting: "touchpadOffWithMouse" }],
  ])
    assert.deepEqual((await s.reader.take(say)).page, page, say);
  for (const ask of ["is this too bright?", "why is it slow?", "write to Anna that I am late"]) assert.equal((await s.reader.take(ask)).rest, ask);
  assert.deepEqual(s.is, before);
  await s.reader.take("text size 14");
  assert.equal(s.is.textSize, 14);
  await s.reader.take("faster animations");
  assert.equal(s.is.animationSpeed, catalogue.byId.get("animationSpeed").options.find((o) => /^fast/i.test(o.label)).value);
});

test("a change of the system is left for its own way: proposed, built, approved", async () => {
  const s = await stand();
  const r = await s.reader.take("time zone Europe/Zurich");
  assert.equal(r.acts.length, 0);
  assert.ok(r.rest);
});

test("a switch with an off in its own name is asked for, not against", async () => {
  const catalogue = loadCatalogue();
  const is = (id, text) => valueSaid(catalogue.byId.get(id), false, text);
  assert.equal(is("touchpadOffWithMouse", "touchpad off with mouse"), true);
  assert.equal(is("touchpadOffWithMouse", "Touchpad aus mit Maus"), true);
  assert.equal(is("typingGuard", "disable the touchpad while typing"), true);
  assert.equal(is("doNotDisturb", "no popups"), true);
  assert.equal(is("doNotDisturb", "keine Benachrichtigungen"), true);
  assert.equal(is("doNotDisturb", "sin notificaciones"), true);
  assert.equal(is("bluetooth", "bluetooth off"), false);
  assert.equal(is("bluetooth", "Bluetooth aus"), false);
  assert.equal(is("nightLight", "night light on"), true);
  assert.equal(is("weather", "Wetter aus dem Internet"), undefined);
});
