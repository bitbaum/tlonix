// The screens, the text size and night light, against programs that only
// pretend: a kscreen-doctor that keeps its screens in a file and moves nothing
// by itself (KWin does not either), and KConfig as one JSON file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalogue, validate } from "../server/catalogue.mjs";
import { drivers, resized } from "../server/drivers.mjs";

const cat = loadCatalogue();
const dir = mkdtempSync(join(tmpdir(), "guide-screens-"));
const screensFile = join(dir, "screens.json");
const configFile = join(dir, "config.json");
const program = (name, body) => {
  writeFileSync(join(dir, name), `#!${process.execPath}\nconst fs = require("node:fs"), args = process.argv.slice(2);\n${body}`);
  chmodSync(join(dir, name), 0o755);
};
program(
  "kscreen-doctor",
  `const file = ${JSON.stringify(screensFile)}, s = JSON.parse(fs.readFileSync(file));
if (args[0] === "-j") { console.log(JSON.stringify(s)); process.exit(); }
const first = () => s.outputs.filter((o) => o.enabled).sort((a, b) => a.priority - b.priority);
for (const a of args) {
  const [, name, what, ...rest] = a.split("."), v = rest.join("."), o = s.outputs.find((o) => o.name === name && o.connected);
  if (!o) process.exit(); // one it does not know: nothing at all is done, and it ends as if all were well (so does the real one)
  if (what === "enable") { if (!o.enabled) { o.priority = first().length + 1; o.enabled = true; } }
  else if (what === "disable") { o.enabled = false; first().forEach((x, i) => (x.priority = i + 1)); }
  else if (what === "scale") o.scale = Number(v);
  else if (what === "mode") o.currentModeId = v;
  else if (what === "position") { const [x, y] = v.split(",").map(Number); if (x < 0 || y < 0) { console.error("negative"); process.exit(1); } o.pos = { x, y }; }
  else if (what === "mirror") o.replicationSource = v === "none" ? 0 : s.outputs.find((x) => x.name === v).id;
  else if (what === "priority") { const l = first().filter((x) => x !== o); l.splice(Number(v) - 1, 0, o); l.forEach((x, i) => (x.priority = i + 1)); }
  else { console.error("what is " + a); process.exit(1); }
}
fs.writeFileSync(file, JSON.stringify(s));`,
);
const keyOf = `const at = (f) => args[args.indexOf(f) + 1], file = ${JSON.stringify(configFile)}, c = JSON.parse(fs.readFileSync(file)), key = [at("--file"), at("--group"), at("--key")].join("/");\n`;
program("kreadconfig6", `${keyOf}console.log(c[key] ?? at("--default"));`);
program("kwriteconfig6", `${keyOf}if (args.includes("--delete")) delete c[key]; else c[key] = args.at(-1); fs.writeFileSync(file, JSON.stringify(c));`);
process.env.PATH = `${dir}:${process.env.PATH}`;
// Nobody's desktop hears of this.
process.env.DBUS_SESSION_BUS_ADDRESS = `unix:path=${join(dir, "no-bus")}`;

const FULL = { id: "1", size: { width: 1920, height: 1080 }, refreshRate: 60 };
const SMALL = { id: "2", size: { width: 1280, height: 720 }, refreshRate: 60 };
let nextId = 1;
const screen = (name, x, y, more = {}) => ({ id: nextId++, name, type: 0, connected: true, enabled: true, priority: 9, scale: 1, rotation: 1, replicationSource: 0, pos: { x, y }, currentModeId: "1", modes: [FULL, SMALL], ...more });
const put = (...outputs) => {
  outputs.sort((a, b) => a.priority - b.priority).forEach((o, i) => (o.priority = i + 1));
  writeFileSync(screensFile, JSON.stringify({ outputs }));
};
const all = () => JSON.parse(readFileSync(screensFile, "utf8"));
const at = () => Object.fromEntries(all().outputs.map((o) => [o.name, o.enabled ? (o.replicationSource ? "mirror" : `${o.pos.x},${o.pos.y}`) : "off"]));
const config = (c) => writeFileSync(configFile, JSON.stringify(c));
const kept = () => JSON.parse(readFileSync(configFile, "utf8"));

const arrangement = cat.byId.get("displayArrangement");
const D = drivers.displayArrangement;
/** Try a value and undo it: everything is as it was. */
async function tried(driver, s, value) {
  const before = all();
  const snap = await driver.snapshot(s);
  await driver.apply(s, value);
  const seen = at();
  const read = await driver.read(s);
  await driver.restore(s, snap);
  assert.deepEqual(all(), before, `${s.id} ${value}: undone`);
  return { seen, read };
}

test("two screens lie as asked, and every arrangement can be undone", async () => {
  put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0));
  const want = {
    right: { "eDP-1": "0,0", "DP-1": "1920,0" },
    left: { "DP-1": "0,0", "eDP-1": "1920,0" },
    above: { "DP-1": "0,0", "eDP-1": "0,1080" },
    mirror: { "eDP-1": "0,0", "DP-1": "mirror" },
    external: { "eDP-1": "off", "DP-1": "0,0" },
    internal: { "eDP-1": "0,0", "DP-1": "off" },
  };
  for (const [v, places] of Object.entries(want)) assert.deepEqual(await tried(D, arrangement, v), { seen: places, read: v }, v);
});

test("a screen that stands upright is as wide as its mode is high, whichever way it was turned", async () => {
  for (const rotation of [2, 8, 32, 128]) {
    put(screen("eDP-1", 0, 0, { priority: 1, scale: 1.25 }), screen("DP-1", 1536, 0, { rotation }));
    assert.deepEqual((await tried(D, arrangement, "left")).seen, { "eDP-1": "1080,0", "DP-1": "0,0" });
    assert.deepEqual(await tried(D, arrangement, "above"), { seen: { "eDP-1": "0,1920", "DP-1": "0,0" }, read: "above" });
  }
});

test("a third screen is arranged too, and comes back", async () => {
  put(screen("eDP-1", 0, 0, { priority: 2 }), screen("DP-2", 3840, 0), screen("DP-1", 1920, 0, { priority: 1, rotation: 2 }));
  assert.deepEqual(await tried(D, arrangement, "right"), { seen: { "eDP-1": "0,0", "DP-1": "1920,0", "DP-2": "3000,0" }, read: "right" });
  assert.deepEqual(await tried(D, arrangement, "left"), { seen: { "DP-1": "0,0", "DP-2": "1080,0", "eDP-1": "3000,0" }, read: "left" });
  assert.deepEqual(await tried(D, arrangement, "above"), { seen: { "DP-1": "0,0", "DP-2": "1080,840", "eDP-1": "0,1920" }, read: "above" });
  assert.deepEqual(await tried(D, arrangement, "mirror"), { seen: { "eDP-1": "0,0", "DP-1": "mirror", "DP-2": "mirror" }, read: "mirror" });
  assert.deepEqual(await tried(D, arrangement, "internal"), { seen: { "eDP-1": "0,0", "DP-1": "off", "DP-2": "off" }, read: "internal" });
  assert.deepEqual(await tried(D, arrangement, "external"), { seen: { "eDP-1": "off", "DP-1": "0,0", "DP-2": "1080,0" }, read: "external" });
});

test("undo knows whose picture a screen showed", async () => {
  const lone = screen("DP-1", 0, 0, { priority: 1 });
  const second = screen("DP-2", 1920, 0);
  put(lone, second, screen("DP-3", 1920, 0, { replicationSource: second.id }));
  await tried(D, arrangement, "right");
});

test("without a built-in screen, the first one is the one that stays", async () => {
  put(screen("DP-2", 1920, 0), screen("DP-1", 0, 0, { priority: 1 }));
  assert.deepEqual((await tried(D, arrangement, "internal")).seen, { "DP-1": "0,0", "DP-2": "off" });
  await assert.rejects(() => D.apply(arrangement, "external"), /no built-in screen/);
});

test("a screen that changes its size keeps its neighbours beside it", async () => {
  const s = cat.byId.get("scale");
  put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0), screen("DP-2", 3840, 0));
  assert.deepEqual((await tried(drivers.scale, s, 1.5)).seen, { "eDP-1": "0,0", "DP-1": "1280,0", "DP-2": "3200,0" });
  assert.deepEqual((await tried(drivers.resolution, cat.byId.get("resolution"), "1280x720")).seen, { "eDP-1": "0,0", "DP-1": "1280,0", "DP-2": "3200,0" });
  // One on the left stays where it is: the edge between them has not moved.
  put(screen("eDP-1", 1920, 0, { priority: 1 }), screen("DP-1", 0, 0));
  assert.deepEqual((await tried(drivers.scale, s, 2)).seen, { "eDP-1": "1920,0", "DP-1": "0,0" });
  // Mirrored or off, a screen has no place to keep.
  put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0, { enabled: false }));
  assert.deepEqual((await tried(drivers.scale, s, 1.5)).seen, { "eDP-1": "0,0", "DP-1": "off" });
});

test("moving a neighbour never lays it over another screen", () => {
  const list = [
    { name: "a", x: 0, y: 0, w: 1920, h: 1080 },
    { name: "b", x: 1920, y: 0, w: 1920, h: 1080 },
    { name: "main", x: 0, y: 1080, w: 1920, h: 1080 },
  ];
  const free = (l) => l.every((p, i) => l.slice(i + 1).every((q) => p.x >= q.x + q.w || q.x >= p.x + p.w || p.y >= q.y + q.h || q.y >= p.y + p.h));
  for (const name of ["a", "b", "main"])
    for (const [w, h] of [[1280, 720], [2560, 1440], [1080, 1920]]) assert.ok(free(resized(list, name, { w, h })), `${name} ${w}x${h}`);
});

test("the size and the arrangement tried together are undone in either order", async () => {
  const s = cat.byId.get("scale");
  for (const order of [["scale", "arr"], ["arr", "scale"]]) {
    put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0));
    const before = all();
    const snaps = { scale: await drivers.scale.snapshot(s), arr: await D.snapshot(arrangement) };
    await Promise.all([drivers.scale.apply(s, 1.5), D.apply(arrangement, "left")]);
    assert.deepEqual(at(), { "eDP-1": "1920,0", "DP-1": "0,0" });
    for (const o of order) await (o === "scale" ? drivers.scale.restore(s, snaps.scale) : D.restore(arrangement, snaps.arr));
    assert.deepEqual(all(), before, order.join(" then "));
  }
  // The arrangement goes back by itself after fifteen seconds; the new scale stays, and leaves no gap.
  put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0));
  const snap = await D.snapshot(arrangement);
  await D.apply(arrangement, "left");
  await drivers.scale.apply(s, 1.5);
  await D.restore(arrangement, snap);
  assert.deepEqual(at(), { "eDP-1": "0,0", "DP-1": "1280,0" });
});

test("scale and resolution tried together, and undone one after the other", async () => {
  const s = cat.byId.get("scale"), r = cat.byId.get("resolution");
  for (const order of [["r", "s"], ["s", "r"]]) {
    put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0));
    const before = all(), snap = { s: await drivers.scale.snapshot(s), r: await drivers.resolution.snapshot(r) };
    await drivers.scale.apply(s, 2);
    await drivers.resolution.apply(r, "1280x720");
    assert.deepEqual(at(), { "eDP-1": "0,0", "DP-1": "640,0" });
    for (const o of order) await (o === "s" ? drivers.scale.restore(s, snap.s) : drivers.resolution.restore(r, snap.r));
    assert.deepEqual(all(), before, order.join(" then "));
  }
});

test("a slider that passes many sizes ends where one step would, and undo finds the way back", async () => {
  const s = cat.byId.get("scale");
  const desk = () => put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 900));
  desk();
  await drivers.scale.apply(s, 3);
  const once = at();
  desk();
  const before = all(), snap = await drivers.scale.snapshot(s);
  for (const v of [1.5, 2, 2.5, 3]) await drivers.scale.apply(s, v);
  assert.deepEqual(at(), once);
  await drivers.scale.restore(s, snap);
  assert.deepEqual(all(), before);
});

test("the size is put back on whichever screen it was tried", async () => {
  const s = cat.byId.get("scale");
  put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0));
  const before = all(), scale = await drivers.scale.snapshot(s), arr = await D.snapshot(arrangement);
  await D.apply(arrangement, "external");
  await drivers.scale.apply(s, 1.5);
  assert.equal(all().outputs.find((o) => o.name === "DP-1").scale, 1.5);
  await drivers.scale.restore(s, scale);
  await D.restore(arrangement, arr);
  assert.deepEqual(all(), before);
});

test("undo goes on without a screen that has been unplugged since", async () => {
  const s = cat.byId.get("scale");
  const unplug = (name) => {
    const now = all();
    Object.assign(now.outputs.find((o) => o.name === name), { connected: false, enabled: false });
    writeFileSync(screensFile, JSON.stringify(now));
  };
  put(screen("eDP-1", 0, 0, { priority: 1 }), screen("DP-1", 1920, 0));
  const scale = await drivers.scale.snapshot(s), arr = await D.snapshot(arrangement);
  await drivers.scale.apply(s, 1.5);
  await D.apply(arrangement, "left");
  unplug("DP-1");
  await D.restore(arrangement, arr);
  await drivers.scale.restore(s, scale);
  const laptop = all().outputs.find((o) => o.name === "eDP-1");
  assert.deepEqual([laptop.enabled, laptop.scale, laptop.pos], [true, 1, { x: 0, y: 0 }]);
  // Only the external one was on: with it gone, the laptop's own is not switched off again.
  put(screen("eDP-1", 0, 0, { enabled: false }), screen("DP-1", 0, 0, { priority: 1 }));
  const only = await D.snapshot(arrangement);
  await D.apply(arrangement, "right");
  unplug("DP-1");
  await D.restore(arrangement, only);
  assert.equal(all().outputs.find((o) => o.name === "eDP-1").enabled, true);
});

test("the scale goes as far as Plasma's own", () => {
  assert.equal(validate(cat.byId.get("scale"), 3), 3);
});

test("bigger text reaches the fixed-width face, in its own family, and undo takes it back", async (t) => {
  const s = cat.byId.get("textSize");
  const own = { "kdeglobals/General/font": "Inter,10,-1,5,400,0,0,0,0,0,0,0,0,0,0,1" };
  config(own);
  const snap = await drivers.fonts.snapshot(s);
  // There is no desktop to tell, and nobody waits ten seconds for its answer.
  const wait = setTimeout;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const told = async (work) => {
    let done = false;
    work.catch(() => {}).finally(() => (done = true));
    while (!done) {
      await new Promise((r) => wait(r, 20));
      t.mock.timers.tick(10_000);
    }
  };
  await told(drivers.fonts.apply(s, 14));
  assert.match(kept()["kdeglobals/General/fixed"], /^Hack,14,/);
  assert.match(kept()["kdeglobals/General/font"], /^Inter,14,/);
  assert.match(kept()["kdeglobals/General/menuFont"], /^Inter,14,/);
  await told(drivers.fonts.restore(s, snap));
  assert.deepEqual(kept(), own);
});

test("night light's schedule goes by the name Plasma has now, and knows the old one", async () => {
  const s = cat.byId.get("nightLightSchedule");
  const read = (c) => (config(c), drivers.kconfig.read(s));
  assert.equal(await read({}), "DarkLight");
  assert.equal(await read({ "kwinrc/NightColor/Mode": "Automatic" }), "DarkLight");
  assert.equal(await read({ "kwinrc/NightColor/Mode": "Constant" }), "Constant");
  assert.equal(validate(s, "Automatic"), "DarkLight", "from a settings file written before");
});
