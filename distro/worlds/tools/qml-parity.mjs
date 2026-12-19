#!/usr/bin/env node
// The desktop's light must be the site's light. This runs the light model twice, in node from
// lib/skystate.js and in Qt's own JavaScript engine from qml/SkyState.js (the file the Plasma plugin
// imports), over random states, and compares every number.
//
//   node worlds/tools/qml-parity.mjs [--n 200] [--seed 1] [--tolerance 1e-6] [--keep]
//
// uniformsFrom is compared over N states and frames (sun -30..70 degrees, the Moon anywhere, every
// weather field, wet and snowCover both unknown and given, wide and tall frames); skyAt and daySeed
// over N moments and places. Exit 1 on any difference. If Qt's `qml` cannot be found (tools/qt.mjs)
// the generated file is evaluated in node instead, and the summary says that Qt was NOT exercised.
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import { skyAt, uniformsFrom, daySeed, fromSiteSky } from "../lib/skystate.js";
import { qtTool } from "./qt.mjs";

const args = Object.fromEntries(process.argv.slice(2).join(" ").split(/\s*--/).filter(Boolean).map((a) => { const [k, ...v] = a.trim().split(/[ =]/); return [k, v.join("=") || true]; }));
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const N = Number(args.n ?? 200), TOL = Number(args.tolerance ?? 1e-6);
let seed = Number(args.seed ?? 1) >>> 0;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * rnd(), pick = (...xs) => xs[Math.floor(rnd() * xs.length)], maybe = (p, f) => (rnd() < p ? f() : undefined);

const cases = [];
for (let i = 0; i < N; i++) {
  const unknown = () => pick(null, undefined, between(0, 1));
  const state = {
    sunAlt: i < 8 ? [-30, -18, -6, -1.2, 0, 5, 30, 70][i] : between(-30, 70), sunHa: between(-180, 180), sunX: maybe(0.4, () => between(-0.2, 1.2)),
    moonAlt: maybe(0.9, () => between(-90, 90)), moonHa: maybe(0.8, () => between(-180, 180)), moonX: maybe(0.4, () => between(-0.2, 1.2)),
    moonFrac: maybe(0.9, () => between(0, 1)), moonPhase: maybe(0.9, () => between(0, 1)),
    cloud: maybe(0.9, () => pick(0, 1, between(0, 1))), rain: maybe(0.9, () => pick(0, between(0, 1))), snow: maybe(0.9, () => pick(0, between(0, 1))), fog: maybe(0.9, () => pick(0, 1, between(0, 1))),
    wind: pick(undefined, between(0, 1), [between(-1, 1), between(-1, 1)]), wet: unknown(), snowCover: unknown(),
    seed: maybe(0.8, rnd), lat: maybe(0.8, () => between(-60, 70)), lst: maybe(0.8, () => between(0, 360)),
    sunY: maybe(0.3, () => between(-0.1, 1.1)), moonY: maybe(0.3, () => between(-0.1, 1.1)),
  };
  const frame = maybe(0.9, () => ({ aspect: maybe(0.9, () => pick(16 / 9, 390 / 844, 1, 21 / 9, between(0.4, 2.6))), fov: maybe(0.9, () => between(0.2, 1.0)), horizon: maybe(0.9, () => between(0, 0.6)) }));
  const when = Math.round(between(Date.UTC(1990, 0, 1), Date.UTC(2060, 0, 1))), place = { lat: between(-65, 70), lon: between(-180, 180) };
  const site = { sunAlt: between(-30, 70), sunX: between(0, 1), moonFrac: maybe(0.8, () => between(0, 1)), moonPhase: maybe(0.8, rnd), weather: pick("clear", "thin", "cloudy", "rain", "snow", "fog", "wind", "nonsense"), moonAt: maybe(0.7, () => ({ x: between(0, 1920), y: between(0, 1080) })) };
  cases.push(JSON.parse(JSON.stringify({ state, frame, when, place, weather: pick("clear", "thin", "cloudy", "rain", "snow", "fog", "wind"), site })));
}
// what both sides compute for one case; written once, run in both engines
const RUN = `function run(S, c) {
  var at = S.skyAt(new Date(c.when), c.place, c.weather); delete at.date;
  var s2 = S.fromSiteSky(c.site, { width: 1920, height: 1080 });
  return { uniforms: S.uniformsFrom(c.state, c.frame), sky: at, seed: S.daySeed(new Date(c.when)), site: S.uniformsFrom(s2, { aspect: 16 / 9 }), chained: S.uniformsFrom(at, c.frame) };
}`;
const want = cases.map((c) => new Function("S", "c", RUN + "\nreturn run(S, c);")({ skyAt, uniformsFrom, daySeed, fromSiteSky }, c));

const lib = join(root, "qml", "SkyState.js"), libText = await readFile(lib, "utf8");
const qml = qtTool("qml");
let got = null, engine = null;
if (qml) {
  // a folder of its own with a name nobody can guess, readable by this user only: the temp folder is shared
  const dir = await mkdtemp(join(process.env.WORLDS_TMP || tmpdir(), "worlds-parity-"));
  await writeFile(join(dir, "cases.js"), `.pragma library\nvar CASES = ${JSON.stringify(cases)};\n${RUN}\n`);
  await writeFile(join(dir, "parity.qml"), `import QtQml
import "${pathToFileURL(lib).href}" as S
import "cases.js" as C
QtObject {
    Component.onCompleted: {
        for (var i = 0; i < C.CASES.length; i++) {
            try { console.log("PARITY " + i + " " + JSON.stringify(C.run(S, C.CASES[i]))); } catch (e) { console.log("PARITY " + i + " ERROR " + e); }
        }
        console.log("PARITY done");
        Qt.quit();
    }
}
`);
  const env = { ...process.env, QT_QPA_PLATFORM: "offscreen", QT_FORCE_STDERR_LOGGING: "1", QT_LOGGING_RULES: "qml.debug=true;default.debug=true", QT_MESSAGE_PATTERN: "%{message}" };
  delete env.WAYLAND_DISPLAY; delete env.DISPLAY;
  const r = spawnSync(qml, ["--apptype", "core", join(dir, "parity.qml")], { env, encoding: "utf8", timeout: 120000, maxBuffer: 256 << 20 });
  const lines = (r.stderr + "\n" + r.stdout).split("\n"), rows = lines.filter((l) => l.startsWith("PARITY "));
  if (!rows.some((l) => l === "PARITY done")) { console.error(`Qt's engine did not finish:\n${lines.filter((l) => !l.startsWith("PARITY ")).slice(0, 12).join("\n")}`); process.exit(1); }
  got = [];
  for (const l of rows) { const m = /^PARITY (\d+) (.*)$/.exec(l); if (m) got[Number(m[1])] = m[2].startsWith("ERROR") ? { error: m[2] } : JSON.parse(m[2]); }
  const v = spawnSync(qml, ["--version"], { env, encoding: "utf8" });
  engine = `Qt's QML engine (${(v.stdout || v.stderr).trim().split("\n")[0] || qml})`;
  if (!args.keep) await rm(dir, { recursive: true, force: true });
} else {
  const box = {}; vm.runInNewContext(libText.replace(/^\.pragma library$/m, "") + "\nthis.S = { skyAt, uniformsFrom, daySeed, fromSiteSky };", box);
  got = cases.map((c) => vm.runInNewContext(RUN + "\nrun(S, c);", { S: box.S, c }));
  engine = "node (Qt's `qml` was not found: THE QT ENGINE WAS NOT EXERCISED)";
}

// compare every number, everywhere
let numbers = 0, worst = 0, worstAt = "", bad = [];
const walk = (a, b, path) => {
  if (typeof a === "number" || typeof b === "number") {
    numbers++;
    const d = Math.abs(a - b) / Math.max(1, Math.abs(a));
    if (!(d <= TOL)) bad.push(`${path}: node ${a}  qml ${b}`);
    if (d > worst) { worst = d; worstAt = path; }
  } else if (a && typeof a === "object") { for (const k of new Set([...Object.keys(a), ...Object.keys(b || {})])) walk(a[k], (b || {})[k], `${path}.${k}`); }
  else if (a !== b && !(a == null && b == null)) bad.push(`${path}: node ${JSON.stringify(a)}  qml ${JSON.stringify(b)}`);
};
want.forEach((w, i) => (got[i]?.error ? bad.push(`case ${i}: ${got[i].error}`) : walk(JSON.parse(JSON.stringify(w)), got[i], `case ${i}`)));
console.log(`qml/SkyState.js against lib/skystate.js, evaluated by ${engine}`);
console.log(`${N} cases, ${numbers} numbers compared (uniformsFrom, skyAt, daySeed, fromSiteSky), tolerance ${TOL}`);
console.log(`largest difference ${worst.toExponential(2)}${worstAt ? ` at ${worstAt}` : ""}`);
if (bad.length) { console.log(`MISMATCH in ${bad.length} values:\n  ${bad.slice(0, 20).join("\n  ")}`); process.exit(1); }
console.log(qml ? "parity: ok" : "parity: ok in node only");
process.exit(qml ? 0 : 2);
