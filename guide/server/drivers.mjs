// How each kind of setting is read, applied live and put back.
//
// A driver gets a setting from the catalogue and a value that validate() has
// already checked. It runs programs with an argument list (never a shell), so
// a value is always one argument and never a command. Each driver has:
//   read(s)            the value as the catalogue types it
//   snapshot(s)        what exactly to put back (defaults to read)
//   apply(s, v)        make it so, live
//   restore(s, snap)   put a snapshot back exactly (defaults to apply)
//   options(s)         the choices, for settings whose choices come from the machine
//   available(s)       does this machine have it at all (a battery, a second
//                      screen)? A setting it does not have is not offered.

import { execFile, spawn } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { call, getProp, setProp, signal, systemBus } from "./dbus.mjs";
import { BUTTONS, deskScript, restoreScript } from "./desks.mjs";
import { launch } from "./open.mjs";

export function run(cmd, args, { timeout = 8000, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { timeout, maxBuffer: 8 << 20 }, (err, stdout, stderr) => {
      if (err) {
        err.message = `${cmd} ${args[0] ?? ""}: ${String(stderr || err.message).trim().slice(0, 400)}`;
        reject(err);
      } else resolve(String(stdout));
    });
    if (input !== undefined) child.stdin.end(input);
  });
}

// ── KConfig ─────────────────────────────────────────────────────────────────
const UNSET = "__tlonix_guide_unset__";

function groupArgs(group) {
  return (Array.isArray(group) ? group : [group]).flatMap((g) => ["--group", g]);
}

export async function kread(file, group, key) {
  const out = await run("kreadconfig6", ["--file", file, ...groupArgs(group), "--key", key, "--default", UNSET]);
  const v = out.replace(/\n$/, "");
  return v === UNSET ? null : v;
}

export async function kwrite(file, group, key, value) {
  const args = ["--notify", "--file", file, ...groupArgs(group), "--key", key];
  if (value === null) args.push("--delete");
  else {
    if (typeof value === "boolean") args.push("--type", "bool");
    args.push(String(value));
  }
  await run("kwriteconfig6", args);
}

const KGLOBAL = { palette: 0, font: 1, style: 2, settings: 3, icon: 4, cursor: 5 };

async function after(steps = []) {
  for (const step of steps) {
    switch (step) {
      case "kwin-reconfigure":
        await call("org.kde.KWin", "/KWin", "org.kde.KWin", "reconfigure");
        break;
      case "kglobal-settings":
        signal("/KGlobalSettings", "org.kde.KGlobalSettings", "notifyChange", "ii", [KGLOBAL.settings, 0]);
        break;
      case "kglobal-cursor":
        signal("/KGlobalSettings", "org.kde.KGlobalSettings", "notifyChange", "ii", [KGLOBAL.cursor, 0]);
        break;
      case "refresh-fonts":
        signal("/KDEPlatformTheme", "org.kde.KDEPlatformTheme", "refreshFonts");
        signal("/KGlobalSettings", "org.kde.KGlobalSettings", "notifyChange", "ii", [KGLOBAL.font, 0]);
        break;
      case "powerdevil-reparse":
        await call("org.kde.Solid.PowerManagement", "/org/kde/Solid/PowerManagement", "org.kde.Solid.PowerManagement", "reparseConfiguration");
        await call("org.kde.Solid.PowerManagement", "/org/kde/Solid/PowerManagement", "org.kde.Solid.PowerManagement", "refreshStatus");
        break;
      case "screensaver-configure":
        await call("org.freedesktop.ScreenSaver", "/ScreenSaver", "org.kde.screensaver", "configure");
        break;
      case "keyboard-reload":
        signal("/Layouts", "org.kde.keyboard", "reloadConfig");
        break;
      default:
        throw new Error(`unknown after-step ${step}`);
    }
  }
}

function fromConfig(raw, p) {
  if (raw === null || raw === "") return p.default === undefined ? null : p.factor ? p.default / p.factor : p.default;
  let v;
  // A name written before the program gave it another one.
  if (p.renamed?.[raw]) return p.renamed[raw];
  if (p.kind === "bool") v = raw === "true";
  else if (p.kind === "int" || p.kind === "float") v = Number(raw);
  else v = raw;
  return p.factor ? v / p.factor : v;
}

function toConfig(v, p) {
  if (p.factor) return Math.round(v * p.factor);
  return v;
}

function kkeys(p) {
  return p.keys ? p.keys.map((k) => ({ file: k.file || p.file, group: k.group, key: k.key })) : [{ file: p.file, group: p.group, key: p.key }];
}

const kconfig = {
  async read(s) {
    const [k] = kkeys(s.params);
    return fromConfig(await kread(k.file, k.group, k.key), s.params);
  },
  async snapshot(s) {
    const out = [];
    for (const k of kkeys(s.params)) out.push({ ...k, raw: await kread(k.file, k.group, k.key) });
    return out;
  },
  async apply(s, v) {
    for (const k of kkeys(s.params)) await kwrite(k.file, k.group, k.key, toConfig(v, s.params));
    await after(s.params.after);
  },
  async restore(s, snap) {
    for (const k of snap) await kwrite(k.file, k.group, k.key, k.raw);
    await after(s.params.after);
  },
};

// ── Text size ──────────────────────────────────────────────────────────────
// Plasma keeps a font as "Family,size,-1,5,weight,…". The general, menu,
// toolbar, fixed-width and window-title fonts follow the size; the smallest
// readable one follows at four fifths. One that nobody has chosen gets the
// general one's family, the fixed-width one its own (Plasma's, Hack). Qt apps
// take it from refreshFonts, window titles from KWin, GTK apps from Plasma's
// own GTK bridge (it watches the notify).
const FONT_KEYS = [
  { group: "General", key: "font", ratio: 1, weight: 400 },
  { group: "General", key: "menuFont", ratio: 1, weight: 400 },
  { group: "General", key: "toolBarFont", ratio: 1, weight: 400 },
  { group: "General", key: "smallestReadableFont", ratio: 0.8, weight: 400 },
  { group: "General", key: "fixed", ratio: 1, weight: 400, family: "Hack" },
  { group: "WM", key: "activeFont", ratio: 1, weight: 400 },
];

function fontSpec(family, size, weight) {
  return `${family},${size},-1,5,${weight},0,0,0,0,0,0,0,0,0,0,1`;
}

const fonts = {
  async read(s) {
    const raw = await kread("kdeglobals", "General", "font");
    const size = raw ? Number(raw.split(",")[1]) : NaN;
    return Number.isFinite(size) ? size : s.default;
  },
  async snapshot() {
    return Promise.all(FONT_KEYS.map(async (k) => ({ ...k, raw: await kread("kdeglobals", k.group, k.key) })));
  },
  async apply(s, v) {
    const now = await this.snapshot();
    const family = now[0].raw?.split(",")[0] || s.params.family;
    // Written one after the other: each writes the whole file anew.
    for (const { raw: cur, ...k } of now) {
      const weight = cur ? cur.split(",")[4] || k.weight : k.weight;
      const fam = cur ? cur.split(",")[0] : k.family || family;
      await kwrite("kdeglobals", k.group, k.key, fontSpec(fam, Math.max(6, Math.round(v * k.ratio)), weight));
    }
    await after(["refresh-fonts", "kwin-reconfigure"]);
  },
  async restore(s, snap) {
    for (const k of snap) await kwrite("kdeglobals", k.group, k.key, k.raw);
    await after(["refresh-fonts", "kwin-reconfigure"]);
  },
};

// ── Colours ────────────────────────────────────────────────────────────────
let schemeCache = null;
async function schemes() {
  if (schemeCache) return schemeCache;
  const out = await run("plasma-apply-colorscheme", ["--list-schemes"]);
  const names = [...out.matchAll(/^\s*\*\s+(\S+)/gm)].map((m) => m[1]);
  schemeCache = names;
  setTimeout(() => (schemeCache = null), 60_000).unref();
  return names;
}

async function currentScheme() {
  return (await kread("kdeglobals", "General", "ColorScheme")) || "BreezeLight";
}

async function pair(s) {
  const have = new Set(await schemes());
  return s.params.pairs.find(([d, n]) => have.has(d) && have.has(n)) || s.params.pairs.at(-1);
}

async function applyScheme(name) {
  if ((await currentScheme()) === name) return;
  await run("plasma-apply-colorscheme", [name]);
}

// Plasma bakes an accent into the scheme's colours, and a scheme applied
// again drops it; so the accent is applied after every scheme change.
async function reapplyAccent() {
  const accent = await kread("kdeglobals", "General", "AccentColor");
  if (accent) await run("plasma-apply-colorscheme", ["--accent-color", rgbToHex(accent)]);
}

async function unitActive(unit) {
  try {
    return (await run("systemctl", ["--user", "is-active", unit])).trim() === "active";
  } catch {
    return false;
  }
}

async function unitExists(unit) {
  try {
    const out = await run("systemctl", ["--user", "show", "-p", "LoadState", "--value", unit]);
    return out.trim() === "loaded";
  } catch {
    return false;
  }
}

const theme = {
  async read(s) {
    for (const u of s.params.sunUnits) if (await unitActive(`${u}.timer`)) return "auto";
    const [, night] = await pair(s);
    return (await currentScheme()) === night ? "dark" : "light";
  },
  async snapshot(s) {
    const timers = {};
    for (const u of s.params.sunUnits) if (await unitExists(`${u}.timer`)) timers[u] = await unitActive(`${u}.timer`);
    return { scheme: await currentScheme(), timers };
  },
  async apply(s, v) {
    const [day, night] = await pair(s);
    for (const u of s.params.sunUnits) {
      if (!(await unitExists(`${u}.timer`))) continue;
      if (v === "auto") {
        await run("systemctl", ["--user", "start", `${u}.timer`]);
        await run("systemctl", ["--user", "start", `${u}.service`]).catch(() => {});
      } else await run("systemctl", ["--user", "stop", `${u}.timer`]);
    }
    if (v !== "auto") await applyScheme(v === "dark" ? night : day);
    await reapplyAccent();
    if (await theme.read(s) !== v) throw new Error("The desktop did not confirm this colour mode.");
  },
  async restore(s, snap) {
    for (const [u, active] of Object.entries(snap.timers)) await run("systemctl", ["--user", active ? "start" : "stop", `${u}.timer`]);
    await applyScheme(snap.scheme);
    await reapplyAccent();
  },
};

function rgbToHex(rgb) {
  const parts = rgb.split(",").map((x) => Number(x));
  if (parts.length < 3 || parts.some((x) => !Number.isFinite(x))) return rgb;
  return "#" + parts.slice(0, 3).map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

// Back to the scheme's own accent: apply the other scheme of the pair and
// then this one, because Plasma will not re-apply the scheme already in use.
async function reapplyScheme() {
  const cur = await currentScheme();
  const other = (await schemes()).find((n) => n !== cur);
  if (other) await run("plasma-apply-colorscheme", [other]);
  await run("plasma-apply-colorscheme", [cur]);
}

const accent = {
  async read() {
    const raw = await kread("kdeglobals", "General", "AccentColor");
    return raw ? rgbToHex(raw) : "scheme";
  },
  async apply(s, v) {
    if (v === "scheme") {
      if ((await kread("kdeglobals", "General", "AccentColor")) === null) return;
      await kwrite("kdeglobals", "General", "AccentColor", null);
      await reapplyScheme();
      return;
    }
    await kwrite("kdeglobals", "General", "AccentColor", hexToRgb(v));
    await run("plasma-apply-colorscheme", ["--accent-color", v]);
  },
};

// ── Screens ────────────────────────────────────────────────────────────────
async function connected() {
  const j = JSON.parse(await run("kscreen-doctor", ["-j"]));
  return (j.outputs || []).filter((o) => o.connected);
}

const byPriority = (a, b) => (a.priority || 99) - (b.priority || 99);

async function mainOutput() {
  const outs = (await connected()).filter((o) => o.enabled).sort(byPriority);
  if (!outs.length) throw new Error("no screen");
  return outs[0];
}

function currentMode(o) {
  return o.modes.find((m) => m.id === o.currentModeId) || o.modes[0];
}

// The quarter turns, plain and mirrored, as KScreen numbers them: such a
// screen is as wide as its mode is high.
const TURNED = new Set([2, 8, 32, 128]);

/** How large a screen is on the desktop: its mode, its scale, and which way it stands. */
function logical(o, { mode = currentMode(o), scale = o.scale } = {}) {
  const size = mode?.size || { width: 1920, height: 1080 };
  const w = Math.round(size.width / (scale || 1));
  const h = Math.round(size.height / (scale || 1));
  return TURNED.has(o.rotation) ? { w: h, h: w } : { w, h };
}

/** Where every screen with a place of its own lies (not one that is off, or shows another's picture). */
function places(outs) {
  return outs.filter((o) => o.enabled && !o.replicationSource).map((o) => ({ name: o.name, x: o.pos.x, y: o.pos.y, ...logical(o) }));
}

const placeArgs = (list) => list.map((p) => `output.${p.name}.position.${p.x},${p.y}`);

const overlap = (list) =>
  list.some((a, i) => list.slice(i + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));

// The screens on the far side of `from`, and those behind them: what moves
// when it grows or shrinks. (A pixel of grace: sizes are rounded.)
function beyond(list, from, at, size, across, breadth) {
  const row = [from];
  for (const a of row)
    for (const b of list)
      if (!row.includes(b) && b[at] >= a[at] + a[size] - 1 && b[across] < a[across] + a[breadth] && a[across] < b[across] + b[breadth]) row.push(b);
  return new Set(row.slice(1));
}

/**
 * The same arrangement with one screen at another size. KWin leaves the
 * others where they were: a gap the pointer cannot cross, or two screens
 * showing the same strip. No arrangement is made worse: where moving a
 * neighbour would lay it over another screen, it stays.
 */
export function resized(list, name, { w, h }) {
  const c = list.find((p) => p.name === name);
  if (!c || (c.w === w && c.h === h)) return list;
  const right = beyond(list, c, "x", "w", "y", "h");
  const below = beyond(list, c, "y", "h", "x", "w");
  const all = { has: () => true };
  const move = (r, b) =>
    list.map((p) =>
      p === c ? { ...c, w, h } : { ...p, x: p.x + (r?.has(p) && p.x >= c.x + c.w - 1 ? w - c.w : 0), y: p.y + (b?.has(p) && p.y >= c.y + c.h - 1 ? h - c.h : 0) },
    );
  const tries = [move(right, below), move(right), move(null, below), move(), move(all, all)];
  return tries.find((t) => !overlap(t)) || tries[0];
}

const samePlaces = (a, b) =>
  a.length === b.length &&
  a.every((p) => b.some((q) => q.name === p.name && q.x === p.x && q.y === p.y && Math.abs(q.w - p.w) <= 1 && Math.abs(q.h - p.h) <= 1));

// Where the screens lay before one began to change its size, and where that
// put them. A slider passes many sizes, and each is reckoned from the start:
// a neighbour that lies lower is passed by a screen that shrinks, and going
// from step to step it would not find its way back.
let began = null;

/** Change one screen's scale or mode, its neighbours staying beside it. */
async function resize(outs, o, setting, change, from) {
  const now = places(outs);
  from ??= began?.name === o.name && samePlaces(began.laid, now) ? began.places : now;
  const then = resized(from, o.name, logical(o, change));
  await run("kscreen-doctor", [`output.${o.name}.${setting}`, ...(then === now || now.length < 2 ? [] : placeArgs(then))]);
  began = { name: o.name, places: from, laid: then };
}

/** Every screen's scale and mode: which one comes first, and so is changed, can change while a change is tried. */
async function screenSizes() {
  const outs = await connected();
  return { screens: outs.map((o) => ({ name: o.name, scale: o.scale, mode: o.currentModeId })), places: places(outs) };
}

// Back to the size it was, and the others to where they lay with it, unless
// they have been arranged anew since: then that arrangement stays, closed up.
// (A screen that has been unplugged since has nothing to put back.)
async function unresize(snap, what) {
  for (const was of snap.screens) {
    const outs = await connected();
    const o = outs.find((x) => x.name === was.name);
    if (!o || (what === "scale" ? o.scale === was.scale : o.currentModeId === was.mode)) continue;
    const now = places(outs);
    const here = now.find((p) => p.name === o.name);
    const from = here && samePlaces(resized(snap.places, o.name, here), now) ? snap.places : undefined;
    if (what === "scale") await resize(outs, o, `scale.${was.scale}`, { scale: was.scale }, from);
    else await resize(outs, o, `mode.${was.mode}`, { mode: o.modes.find((m) => m.id === was.mode) }, from);
  }
}

// One change of the screens at a time: each reads where they all are first.
let screenQueue = Promise.resolve();
function inTurn(work) {
  const next = screenQueue.then(work);
  screenQueue = next.catch(() => {});
  return next;
}

const scale = {
  async read() {
    return Number((await mainOutput()).scale);
  },
  snapshot: screenSizes,
  apply(s, v) {
    return inTurn(async () => {
      const o = await mainOutput();
      await resize(await connected(), o, `scale.${v}`, { scale: v });
    });
  },
  restore(s, snap) {
    return inTurn(() => unresize(snap, "scale"));
  },
};

const SB = "org.kde.ScreenBrightness";
async function brightnessDisplay(s) {
  const names = await getProp(SB, "/org/kde/ScreenBrightness", SB, "DisplaysDBusNames");
  const displays = [];
  for (const n of names) {
    const path = `/org/kde/ScreenBrightness/${n}`;
    displays.push({ path, internal: await getProp(SB, path, `${SB}.Display`, "IsInternal") });
  }
  if (!displays.length) throw new Error("no screen whose brightness can be set");
  if (s.params.prefer === "external") {
    const ext = displays.find((d) => !d.internal);
    if (!ext) throw new Error("no external screen whose brightness can be set");
    return ext;
  }
  return (s.params.prefer === "internal" && displays.find((d) => d.internal)) || displays[0];
}

const brightness = {
  async read(s) {
    const d = await brightnessDisplay(s);
    const [b, max] = [await getProp(SB, d.path, `${SB}.Display`, "Brightness"), await getProp(SB, d.path, `${SB}.Display`, "MaxBrightness")];
    return Math.round((b / max) * 100);
  },
  async snapshot(s) {
    const d = await brightnessDisplay(s);
    return { path: d.path, raw: await getProp(SB, d.path, `${SB}.Display`, "Brightness") };
  },
  async apply(s, v) {
    const d = await brightnessDisplay(s);
    const max = await getProp(SB, d.path, `${SB}.Display`, "MaxBrightness");
    // flag 1: no on-screen indicator; the window shows the change itself
    await call(SB, d.path, `${SB}.Display`, "SetBrightness", "iu", [Math.round((v / 100) * max), 1]);
  },
  async restore(s, snap) {
    await call(SB, snap.path, `${SB}.Display`, "SetBrightness", "iu", [snap.raw, 1]);
  },
  async available(s) {
    return Boolean(await brightnessDisplay(s).catch(() => null));
  },
};

// ── Night light warmth: a preview at once, the setting a moment later ─────
const NL = ["org.kde.KWin", "/org/kde/KWin/NightLight", "org.kde.KWin.NightLight"];
let previewTimer = null;
const nightWarmth = {
  async read(s) {
    const raw = await kread("kwinrc", "NightColor", "NightTemperature");
    return raw ? Number(raw) : s.default;
  },
  async snapshot() {
    return await kread("kwinrc", "NightColor", "NightTemperature");
  },
  async apply(s, v) {
    await call(...NL, "preview", "u", [v]);
    await kwrite("kwinrc", "NightColor", "NightTemperature", v);
    await after(["kwin-reconfigure"]);
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => call(...NL, "stopPreview").catch(() => {}), 2500);
  },
  async restore(s, raw) {
    clearTimeout(previewTimer);
    await kwrite("kwinrc", "NightColor", "NightTemperature", raw);
    await after(["kwin-reconfigure"]);
    await call(...NL, "stopPreview").catch(() => {});
  },
};

// ── Plasma shell: wallpaper and panels, through its scripting interface ───
// Values enter a script only as JSON literals.
// One script at a time: the shell runs them on its main thread anyway, and a
// queue keeps a burst of changes (a model's mood, a dragged slider) in order.
let plasmaQueue = Promise.resolve();
export function plasmaScript(js) {
  const next = plasmaQueue.then(async () => {
    const [out] = await call("org.kde.plasmashell", "/PlasmaShell", "org.kde.PlasmaShell", "evaluateScript", "s", [js]);
    return out;
  });
  plasmaQueue = next.catch(() => {});
  return next;
}

async function wallpaperState() {
  const out = await plasmaScript(`var r=[];desktops().forEach(function(d){var p=d.wallpaperPlugin;d.currentConfigGroup=["Wallpaper",p,"General"];r.push({id:d.id,plugin:p,world:d.readConfig("World",""),own:d.readConfig("OwnWorlds",""),day:Number(d.readConfig("WorldDay",0))||0,look:d.readConfig("Look",""),image:d.readConfig("Image","")})});print(JSON.stringify(r))`);
  return JSON.parse(out);
}

async function installedSky(plugins) {
  for (const p of plugins) {
    const dirs = [join(homedir(), ".local/share/plasma/wallpapers", p), ...(process.env.XDG_DATA_DIRS || "/run/current-system/sw/share").split(":").map((d) => join(d, "plasma/wallpapers", p))];
    for (const d of dirs) if (await stat(d).catch(() => null)) return p;
  }
  return null;
}

async function setWallpapers(list) {
  await plasmaScript(`var want=${JSON.stringify(list)};desktops().forEach(function(d){var w=want.filter(function(x){return x.id===d.id})[0]||want[0];if(!w)return;if(d.wallpaperPlugin!==w.plugin)d.wallpaperPlugin=w.plugin;d.currentConfigGroup=["Wallpaper",w.plugin,"General"];if(w.own!==undefined&&w.own!==null&&d.readConfig("OwnWorlds","")!==w.own)d.writeConfig("OwnWorlds",w.own);if(w.world!==undefined&&w.world!==null){d.writeConfig("World",w.world||"auto");d.writeConfig("WorldDay",w.day||0)}if(w.look!==undefined&&w.look!==null)d.writeConfig("Look",w.look||"auto");if(w.image)d.writeConfig("Image",w.image);})`);
}

/** The Worlds made on this computer; main.mjs says where they are. */
export const ownWorlds = { list: async () => [] };

const worldsIn = (text) => {
  try {
    return JSON.parse(text || "[]");
  } catch {
    return [];
  }
};

// A single selected tile represents the whole desktop, including other displays.
export function commonWorld(desktops, plugins) {
  const choices = desktops.map((d) => {
    if (!plugins.includes(d.plugin)) return null;
    if (d.day > 0 && d.day !== Math.floor(Date.now() / 86400000)) return "auto";
    const raw = (d.world || "").trim();
    if (!raw || raw === "today") return "auto";
    return raw === "none" ? "drawn" : raw;
  });
  return new Set(choices).size === 1 ? choices[0] : null;
}

const world = {
  async read(s) {
    return commonWorld(await wallpaperState(), s.params.plugins);
  },
  snapshot: wallpaperState,
  async apply(s, v) {
    const plugin = (await wallpaperState()).map((d) => d.plugin).find((p) => s.params.plugins.includes(p)) || (await installedSky(s.params.plugins));
    if (!plugin) throw new Error("the sky wallpaper is not installed");
    const own = JSON.stringify(await ownWorlds.list());
    // The list goes first: a World that is not in it yet is not one.
    await setWallpapers([{ plugin, own }]);
    await setWallpapers([{ plugin, world: v }]);
    // The pending card stores the requested value. Verify Plasma itself instead.
    const actual = await wallpaperState();
    if (!actual.length || actual.some((d) => d.plugin !== plugin || d.world !== v || d.day !== 0)) {
      throw new Error("The desktop did not confirm the new wallpaper on every display. Try again.");
    }
  },
  async restore(s, snap) {
    // What was made since stays in the list; the World that stood comes back as the draft it was.
    const now = await wallpaperState();
    await setWallpapers(
      snap.map(({ own, ...d }) => {
        const stood = worldsIn(own).find((w) => w.id === d.world);
        const here = worldsIn(now.find((n) => n.id === d.id)?.own);
        return stood && here.some((w) => w.id === stood.id && w.folder !== stood.folder) ? { ...d, own: JSON.stringify(here.map((w) => (w.id === stood.id ? stood : w))) } : d;
      }),
    );
  },
  /** Which draft of a World made here stands, in a snapshot: its entry in the list. */
  draft(snap) {
    const d = snap.find((x) => /^my-/.test(x.world || ""));
    return (d && worldsIn(d.own).find((w) => w.id === d.world)) || null;
  },
  /** That draft of it in the list again. */
  async redraft(s, entry) {
    const now = await wallpaperState();
    await setWallpapers(now.map((d) => ({ id: d.id, plugin: d.plugin, own: JSON.stringify(worldsIn(d.own).map((w) => (w.id === entry.id ? entry : w))) })));
  },
};

// How much of the sky wallpaper moves: its own setting "Look" (auto, full,
// calm, still), written where the World is written.
const skyLook = {
  async read(s) {
    const sky = (await wallpaperState()).find((d) => s.params.plugins.includes(d.plugin));
    return sky ? sky.look || "auto" : null;
  },
  snapshot: wallpaperState,
  // Only desktops that already show the sky: "make it lighter" must never
  // turn a still picture into the sky (setWallpapers would).
  async apply(s, v) {
    const n = await plasmaScript(`var on=${JSON.stringify(s.params.plugins)},n=0;desktops().forEach(function(d){if(on.indexOf(d.wallpaperPlugin)<0)return;d.currentConfigGroup=["Wallpaper",d.wallpaperPlugin,"General"];d.writeConfig("Look",${JSON.stringify(v)});n++});print(n)`);
    if (!Number(n)) throw new Error("Choose a World before changing its motion.");
    const actual = (await wallpaperState()).filter((d) => s.params.plugins.includes(d.plugin));
    if (actual.length !== Number(n) || actual.some((d) => d.look !== v)) throw new Error("The desktop did not confirm the new motion setting.");
  },
  async restore(s, snap) {
    await setWallpapers(snap);
  },
};

// The weather is asked for in two places, by the sky and by the clock in every
// bar; to a person it is one thing, on or off (TLONIX_WEATHER: as this machine
// has it before anyone chose).
const weatherParts = async (s) =>
  JSON.parse(await plasmaScript(`var on=${JSON.stringify(s.params.plugins)},all=[],first=${JSON.stringify(process.env.TLONIX_WEATHER === "0" ? "false" : "true")};desktops().forEach(function(d){if(on.indexOf(d.wallpaperPlugin)<0)return;d.currentConfigGroup=["Wallpaper",d.wallpaperPlugin,"General"];all.push({desk:d.id,on:String(d.readConfig("Weather",first))!=="false"})});panels().forEach(function(p){p.widgets(${JSON.stringify(s.params.clock)}).forEach(function(w){w.currentConfigGroup=["General"];all.push({bar:p.id,clock:w.id,on:String(w.readConfig("weather",first))!=="false"})})});print(JSON.stringify(all))`));
const setWeather = (parts) =>
  plasmaScript(`${JSON.stringify(parts)}.forEach(function(x){if(x.desk!==undefined){var d=desktopById(x.desk);if(!d)return;d.currentConfigGroup=["Wallpaper",d.wallpaperPlugin,"General"];d.writeConfig("Weather",x.on);d.reloadConfig()}else{var p=panelById(x.bar),w=p&&p.widgetById(x.clock);if(!w)return;w.currentConfigGroup=["General"];w.writeConfig("weather",x.on);w.reloadConfig()}})`);
const weather = {
  async read(s) {
    const parts = await weatherParts(s);
    return parts.length ? parts.some((x) => x.on) : null;
  },
  snapshot: weatherParts,
  async apply(s, v) {
    const parts = await weatherParts(s);
    if (!parts.length) throw new Error("neither the sky nor the clock is on this desktop");
    await setWeather(parts.map((x) => ({ ...x, on: v })));
  },
  async restore(s, snap) {
    await setWeather(snap);
  },
};

const IMAGE = /\.(png|jpe?g|webp|avif|svg)$/i;
async function pictureFiles() {
  const roots = [join(homedir(), "Pictures"), join(homedir(), ".local/share/wallpapers"), "/run/current-system/sw/share/wallpapers"];
  const found = [];
  async function walk(dir, depth) {
    if (found.length >= 60 || depth > 4) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p, depth + 1);
      else if (IMAGE.test(e.name)) {
        const label = p.includes("/share/wallpapers/") ? p.split("/share/wallpapers/")[1].split("/")[0] : e.name.replace(IMAGE, "");
        if (p.includes("/share/wallpapers/") && !/contents\/images\/(1920x1080|3840x2160|2560x1600|1920x1200)/.test(p) && found.some((f) => f.label === label)) continue;
        if (!found.some((f) => f.label === label)) found.push({ value: p, label });
      }
    }
  }
  for (const r of roots) await walk(r, 0);
  return found;
}

const stillWallpaper = {
  async read() {
    const st = await wallpaperState();
    const img = st.find((d) => d.plugin === "org.kde.image");
    return img ? img.image.replace(/^file:\/\//, "") : null;
  },
  snapshot: wallpaperState,
  async apply(s, v) {
    await run("plasma-apply-wallpaperimage", [v]);
  },
  async restore(s, snap) {
    await setWallpapers(snap);
  },
  options: pictureFiles,
};

const panel = {
  async read(s) {
    const out = await plasmaScript(`var p=panels()[0];print(JSON.stringify(p?p[${JSON.stringify(s.params.prop)}]:null))`);
    return JSON.parse(out);
  },
  async snapshot(s) {
    return JSON.parse(await plasmaScript(`print(JSON.stringify(panels().map(function(p){return {id:p.id,v:p[${JSON.stringify(s.params.prop)}]}})))`));
  },
  async apply(s, v) {
    await plasmaScript(`panels().forEach(function(p){p[${JSON.stringify(s.params.prop)}]=${JSON.stringify(v)}})`);
  },
  async restore(s, snap) {
    await plasmaScript(`var want=${JSON.stringify(snap)};panels().forEach(function(p){want.forEach(function(w){if(w.id===p.id)p[${JSON.stringify(s.params.prop)}]=w.v})})`);
  },
};

// ── The desktop's shape: Tlonix's own, like a Mac, like Windows (desks.mjs)
// The choice is written down, and read() answers with what is written: the
// panels are the person's to change afterwards, and a start must not find a
// moved widget "different" and build them again.
const DECO = "org.kde.kdecoration2";
const deskMark = (v) => kwrite("tlonixrc", ["Desktop"], "Style", v);
async function setButtons({ left, right }) {
  await kwrite("kwinrc", [DECO], "ButtonsOnLeft", left);
  await kwrite("kwinrc", [DECO], "ButtonsOnRight", right);
  await after(["kwin-reconfigure"]);
}
const touchpadScroll = { params: { devices: "touchpad", prop: "naturalScroll", kind: "bool" } };
const deskStyle = {
  async read() {
    return (await kread("tlonixrc", ["Desktop"], "Style")) || "tlonix";
  },
  async snapshot() {
    const [dump] = await call("org.kde.plasmashell", "/PlasmaShell", "org.kde.PlasmaShell", "dumpCurrentLayoutJS");
    return {
      style: await kread("tlonixrc", ["Desktop"], "Style"),
      dump: typeof dump === "string" ? dump : Buffer.from(dump).toString("utf8"),
      buttons: { left: await kread("kwinrc", [DECO], "ButtonsOnLeft"), right: await kread("kwinrc", [DECO], "ButtonsOnRight") },
      scroll: await input.snapshot(touchpadScroll).catch(() => []),
    };
  },
  async apply(s, v) {
    await plasmaScript(deskScript(v));
    await setButtons(BUTTONS[v]);
    // A Mac's touchpad moves the page with the fingers. The others keep what the person has.
    if (v === "mac") await input.apply(touchpadScroll, true).catch(() => {});
    await deskMark(v);
  },
  async restore(s, snap) {
    await plasmaScript(restoreScript(snap.dump));
    await setButtons(snap.buttons);
    await input.restore(touchpadScroll, snap.scroll);
    await deskMark(snap.style);
  },
};

// ── Input devices: KWin applies a property at once and writes it down itself
const KI = ["org.kde.KWin", "/org/kde/KWin/InputDevice"];
async function devices(kind) {
  const [names] = await call(...KI, "org.kde.KWin.InputDeviceManager", "ListPointers");
  const out = [];
  for (const n of names) {
    const path = `${KI[1]}/${n}`;
    const touchpad = await getProp(KI[0], path, "org.kde.KWin.InputDevice", "touchpad");
    if ((kind === "touchpad") === touchpad) out.push(path);
  }
  return out;
}

const SIG = { bool: "b", double: "d" };
const input = {
  async available(s) {
    return (await devices(s.params.devices)).length > 0;
  },
  async read(s) {
    const [d] = await devices(s.params.devices);
    if (!d) return null;
    return await getProp(KI[0], d, "org.kde.KWin.InputDevice", s.params.prop);
  },
  async snapshot(s) {
    const out = [];
    for (const d of await devices(s.params.devices)) out.push({ d, v: await getProp(KI[0], d, "org.kde.KWin.InputDevice", s.params.prop) });
    return out;
  },
  async apply(s, v) {
    const list = await devices(s.params.devices);
    if (!list.length) throw new Error(s.params.devices === "touchpad" ? "no touchpad on this computer" : "no mouse found");
    for (const d of list) await setProp(KI[0], d, "org.kde.KWin.InputDevice", s.params.prop, SIG[s.params.kind], v);
  },
  async restore(s, snap) {
    for (const { d, v } of snap) await setProp(KI[0], d, "org.kde.KWin.InputDevice", s.params.prop, SIG[s.params.kind], v).catch(() => {});
  },
};

// ── Swipes ─────────────────────────────────────────────────────────────────
// Three fingers down and up (guide/shell/kwin-swipes.qml reads what they do
// from kwinrc at the moment of the swipe). Only where there is a touchpad.
const swipe = { ...kconfig, available: input.available };

// How many desktops lie side by side: three or four fingers sideways go from
// one to the next, and with only one they go nowhere. Windows on a desktop
// that is taken away move to one that stays (KWin does that).
const VD = ["org.kde.KWin", "/VirtualDesktopManager", "org.kde.KWin.VirtualDesktopManager"];
const desktops = {
  async read() {
    return await getProp(...VD, "count");
  },
  async snapshot() {
    return await this.read();
  },
  async apply(_s, v) {
    const have = await getProp(...VD, "desktops");
    for (let n = have.length; n < v; n++) await call(...VD, "createDesktop", "us", [n, ""]);
    for (const [, id] of have.slice(v).reverse()) await call(...VD, "removeDesktop", "s", [id]);
  },
  async restore(s, snap) {
    await this.apply(s, snap);
  },
};

// ── Sound ──────────────────────────────────────────────────────────────────
const volume = {
  async read() {
    const out = await run("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"]);
    const m = out.match(/Volume:\s*([\d.]+)/);
    return m ? Math.round(Number(m[1]) * 100) : null;
  },
  async snapshot() {
    const out = await run("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"]);
    return { v: Number(out.match(/Volume:\s*([\d.]+)/)?.[1] ?? 0.5), muted: /MUTED/.test(out) };
  },
  async apply(s, v) {
    await run("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", String(v / 100)]);
    if (v > 0) await run("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", "0"]);
  },
  async restore(s, snap) {
    await run("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", String(snap.v)]);
    await run("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", snap.muted ? "1" : "0"]);
  },
};

async function sinks() {
  const dump = JSON.parse(await run("pw-dump", []));
  const meta = dump.find((o) => o.type === "PipeWire:Interface:Metadata" && o.props?.["metadata.name"] === "default");
  const def = meta?.metadata?.find((m) => m.key === "default.audio.sink")?.value?.name;
  const list = dump
    .filter((o) => o.type === "PipeWire:Interface:Node" && o.info?.props?.["media.class"] === "Audio/Sink")
    .map((o) => ({ id: o.id, value: o.info.props["node.name"], label: o.info.props["node.description"] || o.info.props["node.name"] }));
  return { list, def };
}

const audioOutput = {
  async read() {
    return (await sinks()).def ?? null;
  },
  async apply(s, v) {
    const hit = (await sinks()).list.find((x) => x.value === v);
    if (!hit) throw new Error("that sound output is gone");
    await run("wpctl", ["set-default", String(hit.id)]);
  },
  async options() {
    return (await sinks()).list.map(({ value, label }) => ({ value, label }));
  },
};

// ── Do not disturb: an inhibition held by this service ─────────────────────
const NOTIF = ["org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications"];
let dndCookie = null;
const doNotDisturb = {
  async read() {
    if (dndCookie !== null) return true;
    return Boolean(await getProp(NOTIF[0], NOTIF[1], NOTIF[2], "Inhibited"));
  },
  async snapshot() {
    return dndCookie !== null;
  },
  async apply(s, v) {
    if (v && dndCookie === null) {
      const [cookie] = await call(...NOTIF, "Inhibit", "ssa{sv}", [s.params.app, "Do not disturb, asked for in Virgil", {}]);
      dndCookie = cookie;
    } else if (!v && dndCookie !== null) {
      await call(...NOTIF, "UnInhibit", "u", [dndCookie]);
      dndCookie = null;
    }
  },
};

// ── Connections ────────────────────────────────────────────────────────────
function nmFields(line) {
  // nmcli -t escapes ":" inside a field as "\:"
  return line.split(/(?<!\\):/).map((f) => f.replace(/\\:/g, ":"));
}

const wifi = {
  async read() {
    const out = await run("nmcli", ["-t", "-f", "ACTIVE,SSID", "dev", "wifi"]);
    const line = out.split("\n").find((l) => l.startsWith("yes:"));
    return line ? nmFields(line)[1] : null;
  },
  async apply(s, v) {
    // A saved network connects; a new one with a password is joined once from
    // the network icon, so a password never passes through this service.
    await run("nmcli", ["dev", "wifi", "connect", v], { timeout: 30000 });
  },
  async options() {
    const out = await run("nmcli", ["-t", "-f", "SSID,SIGNAL,SECURITY", "dev", "wifi", "list"]);
    const seen = new Map();
    for (const line of out.split("\n").filter(Boolean)) {
      const [ssid, signal, security] = nmFields(line);
      if (!ssid || seen.has(ssid)) continue;
      seen.set(ssid, { value: ssid, label: ssid, detail: `${signal}%${security ? " · locked" : ""}` });
    }
    return [...seen.values()].slice(0, 20);
  },
  async available() {
    const out = await run("nmcli", ["-t", "-f", "TYPE", "device"]).catch(() => "");
    return /^wifi$/m.test(out);
  },
};

const bluetooth = {
  async read() {
    const out = await run("bluetoothctl", ["show"]);
    if (!/Controller/.test(out)) return null;
    return /Powered:\s*yes/.test(out);
  },
  async apply(s, v) {
    await run("bluetoothctl", ["power", v ? "on" : "off"]);
  },
  async available() {
    return (await bluetooth.read().catch(() => null)) !== null;
  },
};

async function desktopFiles() {
  const dirs = [join(homedir(), ".local/share/applications"), ...(process.env.XDG_DATA_DIRS || "/run/current-system/sw/share").split(":").map((d) => join(d, "applications"))];
  const out = new Map();
  for (const dir of dirs) {
    let names;
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const n of names) {
      if (!n.endsWith(".desktop") || out.has(n)) continue;
      const text = await readFile(join(dir, n), "utf8").catch(() => "");
      const main = text.split(/\n\[/)[0];
      if (!/^Categories=.*WebBrowser/m.test(main) || /^NoDisplay=true/m.test(main)) continue;
      out.set(n, { value: n, label: main.match(/^Name=(.*)$/m)?.[1] || n });
    }
  }
  return [...out.values()];
}

const browser = {
  async read() {
    return (await run("xdg-settings", ["get", "default-web-browser"])).trim() || null;
  },
  async apply(s, v) {
    await run("xdg-settings", ["set", "default-web-browser", v]);
  },
  options: desktopFiles,
};

const keyboardLayouts = {
  async read() {
    const raw = await kread("kxkbrc", "Layout", "LayoutList");
    if (raw) {
      const variants = ((await kread("kxkbrc", "Layout", "VariantList")) || "").split(",");
      return raw.split(",").map((l, i) => (variants[i] ? `${l}(${variants[i]})` : l));
    }
    const [list] = await call("org.kde.keyboard", "/Layouts", "org.kde.KeyboardLayouts", "getLayoutsList");
    return list.map(([short, , ]) => short);
  },
  async snapshot() {
    const out = {};
    for (const k of ["LayoutList", "VariantList", "Use"]) out[k] = await kread("kxkbrc", "Layout", k);
    return out;
  },
  async apply(s, v) {
    const layouts = v.map((x) => x.replace(/\(.*\)$/, ""));
    const variants = v.map((x) => x.match(/\((.*)\)$/)?.[1] || "");
    await kwrite("kxkbrc", "Layout", "LayoutList", layouts.join(","));
    await kwrite("kxkbrc", "Layout", "VariantList", variants.join(","));
    await kwrite("kxkbrc", "Layout", "Use", true);
    await after(["keyboard-reload"]);
  },
  async restore(s, snap) {
    for (const [k, raw] of Object.entries(snap)) await kwrite("kxkbrc", "Layout", k, raw);
    await after(["keyboard-reload"]);
  },
};

// ── System-level: read here, changed only through the system change loop ─
const timeZone = {
  async read() {
    return (await run("timedatectl", ["show", "-p", "Timezone", "--value"])).trim();
  },
  async options() {
    return (await run("timedatectl", ["list-timezones"])).split("\n").filter(Boolean).map((z) => ({ value: z, label: z.replace(/_/g, " ") }));
  },
};

const installApp = {
  async read() {
    return null;
  },
};

const listeningRoom = {
  async read() {
    return null;
  },
  async apply() {
    await launch("tlonix-music", []);
  },
  async restore() {},
};

const TERMINAL_FROM_APP = {
  kitty: "kitty-zellij",
  ghostty: "ghostty",
  alacritty: "alacritty",
  wezterm: "wezterm",
  konsole: "konsole",
};

const terminal = {
  async read() {
    const app = await kread("kdeglobals", "General", "TerminalApplication");
    if (!app) return "kitty-zellij";
    return TERMINAL_FROM_APP[app.trim()] || app.trim();
  },
};


// ── Displays: modes, refresh rates, a second screen ────────────────────────
// A wrong mode can leave a screen black, so these settings carry
// "confirm" in the catalogue: unless the person says to keep it, the state
// puts the screen back after that many seconds.
function sizeOf(m) {
  return `${m.size.width}x${m.size.height}`;
}

const resolution = {
  async read() {
    return sizeOf(currentMode(await mainOutput()));
  },
  snapshot: screenSizes,
  apply(s, v) {
    return inTurn(async () => {
      const o = await mainOutput();
      const rate = currentMode(o).refreshRate;
      const fits = o.modes.filter((m) => sizeOf(m) === v);
      if (!fits.length) throw new Error(`this screen has no ${v} mode`);
      // The same refresh rate if it has one, else the highest.
      fits.sort((a, b) => Math.abs(a.refreshRate - rate) - Math.abs(b.refreshRate - rate) || b.refreshRate - a.refreshRate);
      await resize(await connected(), o, `mode.${fits[0].id}`, { mode: fits[0] });
    });
  },
  restore(s, snap) {
    return inTurn(() => unresize(snap, "mode"));
  },
  async options() {
    const o = await mainOutput();
    const seen = new Map();
    for (const m of [...o.modes].sort((a, b) => b.size.width * b.size.height - a.size.width * a.size.height)) {
      const v = sizeOf(m);
      if (!seen.has(v)) seen.set(v, { value: v, label: v.replace("x", " × "), detail: (o.preferredModes || []).includes(m.id) ? "recommended" : undefined });
    }
    return [...seen.values()];
  },
};

const refreshRate = {
  async read() {
    return Math.round(currentMode(await mainOutput()).refreshRate);
  },
  snapshot: resolution.snapshot,
  restore: resolution.restore,
  apply(s, v) {
    return inTurn(async () => {
      const o = await mainOutput();
      const size = sizeOf(currentMode(o));
      const hit = o.modes.filter((m) => sizeOf(m) === size).find((m) => Math.round(m.refreshRate) === Number(v));
      if (!hit) throw new Error(`this screen has no ${v} Hz at ${size}`);
      await run("kscreen-doctor", [`output.${o.name}.mode.${hit.id}`]); // (the same size: nobody beside it moves)
    });
  },
  async options() {
    const o = await mainOutput();
    const size = sizeOf(currentMode(o));
    const rates = [...new Set(o.modes.filter((m) => sizeOf(m) === size).map((m) => Math.round(m.refreshRate)))].sort((a, b) => b - a);
    return rates.map((r) => ({ value: r, label: `${r} Hz` }));
  },
  async available() {
    return (await refreshRate.options().catch(() => [])).length > 1;
  },
};

// The screen everything is arranged around: the built-in one, or, on a
// computer that has none, the one Plasma calls first. And the others, from
// left to right as they are now.
async function deskOutputs() {
  const outs = await connected();
  const panel = outs.find((o) => /^(eDP|LVDS|DSI)/i.test(o.name) || o.type === 7 || o.type === "Panel");
  const inner = panel || outs.filter((o) => o.enabled).sort(byPriority)[0] || outs[0];
  const others = outs.filter((o) => o !== inner).sort((a, b) => a.pos.x - b.pos.x || a.pos.y - b.pos.y);
  return { outs, panel, inner, others };
}

const displayArrangement = {
  async read() {
    const { inner, others } = await deskOutputs();
    if (!others.length) return null;
    const on = others.filter((o) => o.enabled);
    if (!on.length) return "internal";
    if (!inner.enabled) return "external";
    if (inner.replicationSource || on.some((o) => o.replicationSource)) return "mirror";
    const sides = new Set(
      on.map((o) => (o.pos.y < inner.pos.y && o.pos.y + logical(o).h <= inner.pos.y + 1 ? "above" : o.pos.x < inner.pos.x ? "left" : "right")),
    );
    return sides.size === 1 ? [...sides][0] : null; // some here, some there: an arrangement of their own
  },
  async snapshot() {
    const { outs } = await deskOutputs();
    const nameOf = new Map(outs.map((o) => [o.id, o.name]));
    return outs.sort(byPriority).map((o) => ({ name: o.name, enabled: o.enabled, x: o.pos.x, y: o.pos.y, ...logical(o), mirror: nameOf.get(o.replicationSource) || null }));
  },
  apply(s, v) {
    return inTurn(async () => {
      const { panel, inner, others } = await deskOutputs();
      if (!others.length) throw new Error("there is no second screen");
      if (v === "external" && !panel) throw new Error("this computer has no built-in screen to switch off");
      const each = (what) => others.map((o) => `output.${o.name}.${what}`);
      const own = `output.${inner.name}`;
      const main = { name: inner.name, ...logical(inner) };
      // The others in one row, from x on, standing on one line.
      const sizes = others.map((o) => ({ name: o.name, ...logical(o) }));
      const high = Math.max(...sizes.map((o) => o.h));
      const row = (x, foot) => sizes.map((o) => ({ ...o, x: (x += o.w) - o.w, y: foot ? high - o.h : 0 }));
      const apart = [`${own}.enable`, ...each("enable"), `${own}.mirror.none`, ...each("mirror.none")];
      const args = {
        right: () => [...apart, ...placeArgs([{ ...main, x: 0, y: 0 }, ...row(main.w)])],
        left: () => [...apart, ...placeArgs([...row(0), { ...main, x: sizes.reduce((x, o) => x + o.w, 0), y: 0 }])],
        above: () => [...apart, ...placeArgs([...row(0, true), { ...main, x: 0, y: high }])],
        mirror: () => [`${own}.enable`, ...each("enable"), `${own}.mirror.none`, ...each(`mirror.${inner.name}`)],
        external: () => [...each("enable"), ...each("mirror.none"), `${own}.disable`, ...placeArgs(row(0))],
        internal: () => [`${own}.enable`, `${own}.mirror.none`, ...each("mirror.none"), ...each("disable")],
      }[v]();
      await run("kscreen-doctor", args);
    });
  },
  restore(s, snap) {
    return inTurn(async () => {
      const outs = await connected();
      // A screen unplugged since is left out; if none that was on is still there, what is on now stays on.
      snap = snap.filter((o) => outs.some((x) => x.name === o.name));
      if (!snap.some((o) => o.enabled)) return;
      const given = (o) => (snap.some((x) => x.name === o.mirror) ? o.mirror : "none");
      // A screen that has changed its size since (the scale, tried beside this) keeps it, and its neighbours make room.
      const now = places(outs);
      const apart = (o) => o.enabled && !o.mirror;
      let back = snap.filter(apart);
      for (const p of now) back = resized(back, p.name, p);
      back = [...back, ...snap.filter((o) => !apart(o))]; // (off, or another's picture: only remembered)
      const args = snap.map((o) => `output.${o.name}.${o.enabled ? "enable" : "disable"}`);
      args.push(...snap.map((o) => `output.${o.name}.mirror.${given(o)}`), ...placeArgs(back));
      // Which screen comes first (the bar, the login): one that was off comes back last. In order, each takes its place.
      snap.filter((o) => o.enabled).forEach((o, i) => args.push(`output.${o.name}.priority.${i + 1}`));
      await run("kscreen-doctor", args);
    });
  },
  async available() {
    return (await deskOutputs().catch(() => ({ others: [] }))).others.length > 0;
  },
};

// ── Region: the system language (a system change) and per-person formats ──
const language = {
  async read() {
    const out = await run("localectl", ["status"]);
    const m = out.match(/LANG=([^\s]+)/);
    return m ? m[1] : null;
  },
};

// Formats can be any language this machine has generated (the system
// language among them): a locale that is not there would be ignored.
const LANGUAGE = new Intl.DisplayNames(["en"], { type: "language" });
const REGION = new Intl.DisplayNames(["en"], { type: "region" });
async function locales() {
  const out = await run("locale", ["-a"]).catch(() => "");
  const seen = new Map();
  for (const l of out.split("\n")) {
    const m = l.trim().match(/^([a-z]{2,3})_([A-Z]{2})\.(utf8|UTF-8)$/);
    if (!m) continue;
    const value = `${m[1]}_${m[2]}.UTF-8`;
    let label = value;
    try {
      label = `${LANGUAGE.of(m[1])} (${REGION.of(m[2])})`;
    } catch {}
    seen.set(value, { value, label });
  }
  return [...seen.values()].sort((a, b) => a.label.localeCompare(b.label));
}

const formats = {
  ...kconfig,
  async options(s) {
    return [{ value: "", label: s.id === "formats" ? "The system's" : "Same as the region" }, ...(await locales())];
  },
};

// ── Power ───────────────────────────────────────────────────────────────────
const UP = "org.freedesktop.UPower";
const DISPLAY_DEVICE = "/org/freedesktop/UPower/devices/DisplayDevice";
const upower = (prop, path = DISPLAY_DEVICE) => getProp(UP, path, `${UP}.Device`, prop, systemBus());

function duration(sec) {
  if (!sec) return null;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

const battery = {
  // A small card, read only: charge, what it is doing, how long, how worn.
  async read() {
    const [pct, state, toEmpty, toFull] = await Promise.all([upower("Percentage"), upower("State"), upower("TimeToEmpty"), upower("TimeToFull")]);
    const doing = { 1: "charging", 2: "on battery", 4: "full", 5: "not charging" }[state] || "";
    const left = state === 1 ? duration(toFull) && `${duration(toFull)} to full` : state === 2 ? duration(toEmpty) && `${duration(toEmpty)} left` : null;
    const health = await batteryHealth();
    return [`${Math.round(pct)}%`, doing, left, health !== null ? `health ${health}%` : null].filter(Boolean).join(", ");
  },
  async available() {
    return Boolean(await upower("IsPresent").catch(() => false)) && (await upower("Type").catch(() => 0)) === 2;
  },
};

async function batteryHealth() {
  try {
    const [paths] = await call(UP, "/org/freedesktop/UPower", UP, "EnumerateDevices", "", [], systemBus());
    for (const p of paths.filter((x) => /battery_BAT/i.test(x))) {
      const cap = await upower("Capacity", p);
      if (cap) return Math.round(cap);
    }
  } catch {}
  return null;
}

const PP = [
  ["org.freedesktop.UPower.PowerProfiles", "/org/freedesktop/UPower/PowerProfiles", "org.freedesktop.UPower.PowerProfiles"],
  ["net.hadess.PowerProfiles", "/net/hadess/PowerProfiles", "net.hadess.PowerProfiles"],
];
async function profiles() {
  for (const [dest, path, iface] of PP) {
    const v = await getProp(dest, path, iface, "ActiveProfile", systemBus()).catch(() => null);
    if (v) return { dest, path, iface, active: v };
  }
  throw new Error("power-profiles-daemon is not running");
}

const powerProfile = {
  async read() {
    return (await profiles()).active;
  },
  async apply(s, v) {
    const p = await profiles();
    await setProp(p.dest, p.path, p.iface, "ActiveProfile", "s", v, systemBus());
  },
  async available() {
    return Boolean(await profiles().catch(() => null));
  },
};

async function thresholdFiles() {
  const dir = "/sys/class/power_supply";
  const out = [];
  for (const n of await readdir(dir).catch(() => [])) {
    if (!/^BAT/.test(n)) continue;
    const f = join(dir, n, "charge_control_end_threshold");
    if (await stat(f).catch(() => null)) out.push(f);
  }
  return out;
}

const chargeLimit = {
  // Read here; set by the system (tlonix.json → a boot-time service), after approval.
  async read() {
    const [f] = await thresholdFiles();
    return f ? Number((await readFile(f, "utf8")).trim()) : null;
  },
  async available() {
    return (await thresholdFiles()).length > 0;
  },
};

export const drivers = {
  kconfig,
  fonts,
  theme,
  accent,
  scale,
  brightness,
  nightWarmth,
  world,
  skyLook,
  weather,
  stillWallpaper,
  panel,
  deskStyle,
  input,
  swipe,
  desktops,
  volume,
  audioOutput,
  doNotDisturb,
  wifi,
  bluetooth,
  browser,
  keyboardLayouts,
  timeZone,
  installApp,
  listeningRoom,
  terminal,
  resolution,
  refreshRate,
  displayArrangement,
  language,
  battery,
  powerProfile,
  chargeLimit,
  formats,
};

export function driverFor(s) {
  const d = drivers[s.driver];
  if (!d) throw new Error(`no driver ${s.driver}`);
  return d;
}
