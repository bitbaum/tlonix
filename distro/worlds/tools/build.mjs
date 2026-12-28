#!/usr/bin/env node
// Build what is derived from the Worlds: the registry, and each World's shader in both dialects.
//
//   node worlds/tools/build.mjs                 registry.js + registry.json, from every manifest
//   node worlds/tools/build.mjs --dist DIR      also write DIR/web/<id>.frag and DIR/qt/<id>.frag
//                                               (and <id>.bake.frag), ready for WebGL2 and for qsb
//   node worlds/tools/build.mjs --check [DIR]   validate World packages (all of them, or one
//                                               directory) against SPEC.md, and change nothing
//   node worlds/tools/build.mjs --dist DIR --no-registry   the shaders only: nothing in worlds/ is
//                                               rewritten (for tools that build while others edit)
//   node worlds/tools/build.mjs --qml           rewrite only what is in qml/
//
// Also derived, for the desktop (SPEC.md, "The desktop port"): qml/SkyState.js, the light model of
// lib/skystate.js as a QML library, and qml/WorldEffect.qml, a ShaderEffect with one property per
// uniform of the contract. Both are committed; --check fails when either is stale.
//
// The wrappers come from lib/assemble.js, the module the browser engine itself uses, so what is
// baked for the desktop is the text the site compiles.
import { readFile, writeFile, readdir, mkdir, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, resolve, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { ANYWHERE, KINDS } from "../lib/visitors.js";
import { assemble, includesOf, UNIFORMS, SAMPLERS, LIB_CHUNKS } from "../lib/assemble.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2), flag = (n) => argv.includes(n), after = (n) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : null; };
const read = (p) => readFile(p, "utf8"), exists = (p) => stat(p).then(() => true, () => false);

// ------------------------------------------------------------------ the limits a package must keep (SPEC.md, "Safety")
export const LIMITS = { fragBytes: 64 * 1024, files: 8, packageBytes: 2 * 1024 * 1024, bakeSide: 4096, loopBound: 6000 };
export const MOODS = ["still", "vast", "luminous", "nocturnal", "rain", "sacred", "strange", "mechanical", "organic", "warm", "cold"];
const FILES = /^(manifest\.json|world\.frag|bake\.frag|preview\.(jpg|webp)|preview-portrait\.(jpg|webp)|README\.md|LICENSE)$/;

const chunks = Object.fromEntries(await Promise.all(LIB_CHUNKS.map(async (n) => [n, await read(join(root, "lib", `${n}.glsl`))])));
const lib = (name) => chunks[name];

function checkSource(src, name, entry, errs) {
  const bare = src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  if (Buffer.byteLength(src) > LIMITS.fragBytes) errs.push(`${name}: larger than ${LIMITS.fragBytes} bytes`);
  if (!new RegExp(`\\bvec4\\s+${entry}\\s*\\(\\s*vec2\\s+\\w+\\s*\\)`).test(bare)) errs.push(`${name}: must define vec4 ${entry}(vec2 uv)`);
  for (const [re, why] of [
    [/^\s*#\s*(version|extension|pragma|line)\b/m, "sets its own #version, #extension or #pragma"],
    [/\bvoid\s+main\s*\(/, "defines main(); the wrapper does"],
    [/\b(uniform|in|out|layout|attribute|varying)\s+(?!vec|float|int|mat|bool|sampler)/, null],
    [/^\s*(layout\s*\(|uniform\s|in\s+vec|out\s+vec)/m, "declares its own uniforms or interface; the contract is fixed"],
    [/\b(gl_FragCoord|gl_FragColor|gl_FragDepth|qt_TexCoord0|qt_Opacity|qt_Matrix)\b/, "uses a dialect's built-in; take uv from the entry function"],
    [/\b(texture|textureLod|texelFetch|textureSize|textureGrad)\s*\(/, "samples a texture directly; use wSky, wBake, wBakeLod (or skyAt, skyDir)"],
    [/\bwhile\s*\(|\bdo\s*\{/, "has an unbounded loop form (while/do); use for with a constant bound"],
    [/\bdiscard\b/, "uses discard; return alpha 0 instead"],
  ]) if (why && re.test(bare)) errs.push(`${name}: ${why}`);
  // a word that is reserved in one dialect compiles in the other, and fails late (in qsb, or only on the desktop)
  const reserved = bare.match(/\b(patch|sample|filter|input|output|common|partition|active|smooth|flat|precise|buffer|shared|resource|half|fixed|unsigned|inline|noinline|static|packed|class|union|enum|template|this|namespace|using|cast|asm|interface|long|short|double|goto|typedef|sizeof|superp|external|extern|public|volatile|restrict|coherent|readonly|writeonly|subroutine|centroid|noperspective|varying|attribute)\b/);
  if (reserved) errs.push(`${name}: "${reserved[1]}" is a reserved word in one of the dialects; choose another name`);
  for (const m of bare.matchAll(/\bfor\s*\(([^;]*);([^;]*);/g)) {
    const bound = /[<>]=?\s*([\w.]+)\s*$/.exec(m[2].trim());
    const n = bound && (/^\d+$/.test(bound[1]) ? Number(bound[1]) : Number((new RegExp(`const\\s+int\\s+${bound[1]}\\s*=\\s*(\\d+)`).exec(bare) || new RegExp(`#define\\s+${bound[1]}\\s+(\\d+)`).exec(bare) || [])[1]));
    if (bound && Number.isFinite(n) && n > LIMITS.loopBound) errs.push(`${name}: a loop runs ${n} times; the limit is ${LIMITS.loopBound}`);
  }
  // a structure chosen with ?: compiles for the desktop, and a browser refuses the whole World
  for (const [, type] of bare.matchAll(/\bstruct\s+(\w+)/g)) {
    const makes = [type, ...[...bare.matchAll(new RegExp(`\\b${type}\\s+(\\w+)\\s*\\(`, "g"))].map((m) => m[1])];
    if (new RegExp(`[?:]\\s*(${makes.join("|")})\\s*\\(`).test(bare)) errs.push(`${name}: chooses a ${type} with ?:, which browsers refuse; use if and else`);
  }
  for (const inc of includesOf(src)) if (!(inc in chunks)) errs.push(`${name}: unknown include <${inc}>`);
}

// Read and validate one World directory. Returns { manifest, world, bake, errors, hash }.
export async function readWorld(dir) {
  const errs = [], id = basename(dir);
  const names = await readdir(dir);
  for (const n of names) if (!FILES.test(n)) errs.push(`unexpected file ${n}: a World is a manifest, one or two fragment shaders and a preview`);
  if (names.length > LIMITS.files) errs.push(`more than ${LIMITS.files} files`);
  let size = 0; for (const n of names) size += (await stat(join(dir, n))).size;
  if (size > LIMITS.packageBytes) errs.push(`package is ${size} bytes; the limit is ${LIMITS.packageBytes}`);
  let m = null;
  try { m = JSON.parse(await read(join(dir, "manifest.json"))); } catch (e) { errs.push(`manifest.json: ${e.message}`); return { errors: errs }; }
  if (m.id !== id || !/^[a-z][a-z0-9-]{1,31}$/.test(m.id || "")) errs.push(`manifest.id must equal the directory name and match [a-z][a-z0-9-]{1,31}`);
  for (const k of ["name", "description", "prompt"]) if (typeof m[k] !== "string" || !m[k].trim()) errs.push(`manifest.${k} is missing`);
  if (m.tagline != null && (typeof m.tagline !== "string" || !m.tagline.trim() || m.tagline.length > 60)) errs.push("manifest.tagline must be one short line, at most 60 characters");
  if (m.haiku != null && (!Array.isArray(m.haiku) || m.haiku.length !== 3 || m.haiku.some((l) => typeof l !== "string" || !l.trim()))) errs.push("manifest.haiku must be three lines");
  if (m.status === "registered" && !(m.tagline && m.haiku)) errs.push("a registered World has a tagline and a haiku");
  if (!Array.isArray(m.music) || m.music.length < 2 || m.music.length > 3 || m.music.some((x) => !MOODS.includes(x))) errs.push(`manifest.music must list two or three of: ${MOODS.join(", ")}`);
  for (const o of ["landscape", "portrait"]) {
    const c = m.composition?.[o];
    if (!c) { errs.push(`manifest.composition.${o} is missing: every World is composed for both`); continue; }
    if (!(c.horizon >= 0 && c.horizon <= 0.8)) errs.push(`composition.${o}.horizon must be 0..0.8`);
    if (!(c.fov >= 0.15 && c.fov <= 1.2)) errs.push(`composition.${o}.fov must be 0.15..1.2`);
    if (!Array.isArray(c.safe) || !c.safe.length || c.safe.some((p) => !(p?.length === 2 && p.every((v) => v >= 0 && v <= 1)))) errs.push(`composition.${o}.safe must list at least one [x, y] where words may stand`);
  }
  if (m.calmFps != null && !(m.calmFps >= 0.2 && m.calmFps <= 30)) errs.push("manifest.calmFps must be 0.2..30: frames a second the World needs when nothing falls");
  if (m.visitors != null && (!Array.isArray(m.visitors) || !m.visitors.length || m.visitors.some((v) => !KINDS.includes(v?.kind) || (["cat", "fox"].includes(v.kind) && !(v.z >= 2 && v.z <= 60 && v.eye >= 0.3 && v.eye <= 20)) || (v.back != null && !["left", "right"].includes(v.back)) || (v.lamp != null && !(v.lamp >= 0 && v.lamp <= 1))))) errs.push(`manifest.visitors must list who may pass by (${KINDS.join(", ")}); one that walks says how far away (z, 2..60 m) and how high the eye stands (eye)`);
  const world = await read(join(dir, "world.frag")).catch(() => null);
  if (world == null) errs.push("world.frag is missing"); else checkSource(world, "world.frag", "world", errs);
  let bake = null;
  if (m.bake === "frame") { // kept once for every pixel of the frame, by the World's own keep(uv)
    if (world != null) checkSource(world, "world.frag", "keep", errs);
  } else if (m.bake) {
    const [bw, bh] = m.bake.size || [];
    if (!(bw >= 16 && bw <= LIMITS.bakeSide && bh >= 16 && bh <= LIMITS.bakeSide)) errs.push(`manifest.bake.size must be [w, h], each 16..${LIMITS.bakeSide}`);
    bake = await read(join(dir, "bake.frag")).catch(() => null);
    if (bake == null) errs.push("manifest names a bake pass but bake.frag is missing"); else checkSource(bake, "bake.frag", "bake", errs);
  } else if (names.includes("bake.frag")) errs.push("bake.frag is present but the manifest has no bake entry");
  // the address of a World is the hash of what it is: its sources and the manifest
  const h = createHash("sha256");
  for (const part of [JSON.stringify(m), world ?? "", bake ?? ""]) { h.update(String(Buffer.byteLength(part))); h.update("\n"); h.update(part); }
  return { id, dir, manifest: m, world, bake, errors: errs, hash: h.digest("hex") };
}

// ------------------------------------------------------------------ what the desktop needs, derived
// Qt 6's QML engine takes modern JavaScript except object spread and the logical assignments
// (tested in Qt 6.12: `??`, `?.`, `**`, default and destructured parameters, call spread and template
// literals all pass). So a module becomes a QML library by dropping `export` and writing each
// `{ a, ...x, b }` as Object.assign({ a }, x, { b }); anything else it cannot carry stops the build.
export function qmlLibrary(src, from, usage) {
  let s = src.replace(/^export /gm, "");
  for (let guard = 0; guard < 100; guard++) {
    const m = /([{,]\s*)\.\.\.([A-Za-z_$][\w$.]*)/.exec(s);
    if (!m) break;
    const at = m.index + m[1].length;
    let open = -1, depth = 0;
    for (let i = at - 1; i >= 0; i--) { const c = s[i]; if (c === "}" || c === "]" || c === ")") depth++; else if (c === "{" || c === "[" || c === "(") { if (depth === 0) { open = i; break; } depth--; } }
    if (open < 0 || s[open] !== "{") throw new Error(`${from}: a spread at offset ${at} that is not in an object literal; the QML library cannot carry it`);
    let close = -1; depth = 0;
    for (let i = at; i < s.length; i++) { const c = s[i]; if (c === "{" || c === "[" || c === "(") depth++; else if (c === "}" || c === "]" || c === ")") { if (depth === 0) { close = i; break; } depth--; } }
    if (close < 0) throw new Error(`${from}: unbalanced braces after the spread at offset ${at}`);
    const pre = s.slice(open + 1, at), post = s.slice(at + 3 + m[2].length, close).replace(/^\s*,/, "");
    s = `${s.slice(0, open)}Object.assign({${pre.replace(/\s*$/, " ")}}, ${m[2]}, {${post}})${s.slice(close + 1)}`;
  }
  const bare = s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [re, what] of [[/^\s*(import|export)\b/m, "module syntax"], [/(\|\||&&|\?\?)=/, "a logical assignment"], [/[{,]\s*\.\.\.[A-Za-z_$]/, "an object spread"], [/\basync\b|\bawait\b/, "async code"]])
    if (re.test(bare)) throw new Error(`${from}: ${what} the QML library cannot carry`);
  return `.pragma library\n// Generated from worlds/${from} by tools/build.mjs. Do not edit by hand.\n${usage}\n${s}`;
}
const QML_TYPE = { float: "real", vec2: "vector2d", vec3: "vector3d", vec4: "vector4d", mat4: "matrix4x4" };
const QML_ZERO = { float: "0", vec2: "Qt.vector2d(0, 0)", vec3: "Qt.vector3d(0, 0, 0)", vec4: "Qt.vector4d(0, 0, 0, 0)", mat4: "Qt.matrix4x4()" };
// A ShaderEffect that carries the contract: one property per uniform, named as the shader names it
// (Qt matches the block's members by name), and apply(u) to take the values SkyState.uniformsFrom returns.
export function qmlWorldEffect() {
  const set = ([t, n]) => t === "float" ? `if (u.${n} != null) ${n} = u.${n};`
    : t === "mat4" ? `if (u.${n}) { const m = u.${n}; ${n} = Qt.matrix4x4(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], m[3], m[7], m[11], m[15]); }` // ours is column-major, Qt's constructor row-major
    : `if (u.${n}) ${n} = Qt.${QML_TYPE[t]}(${Array.from({ length: Number(t.slice(3)) }, (_, i) => `u.${n}[${i}]`).join(", ")});`;
  return `// Generated from the uniform contract (worlds/lib/assemble.js) by tools/build.mjs. Do not edit by hand.
// One World on the desktop: set fragmentShader to "<id>.frag.qsb", uSky to the sky behind it (a
// ShaderEffectSource), uBake to the World's bake (or to any texture when it has none), and call
// apply(SkyState.uniformsFrom(state, { aspect, fov, horizon })) when the sky's state changes.
import QtQuick

ShaderEffect {
${UNIFORMS.map(([t, n, doc]) => `    property ${QML_TYPE[t]} ${n}: ${n === "uResolution" ? "Qt.vector2d(width, height)" : n === "uTier" ? "2" : n === "uAspect" ? "width / Math.max(1, height)" : n === "uPointer" ? "Qt.vector4d(0.5, 0.5, 0, 99)" : QML_ZERO[t]}    // ${doc}`).join("\n")}
${SAMPLERS.map(([n, doc]) => `    property variant ${n}    // ${doc}`).join("\n")}

    function apply(u) {
${UNIFORMS.filter(([, n]) => !["uResolution", "uTime", "uTier", "uPointer", "uSkyTex"].includes(n)).map((x) => `        ${set(x)}`).join("\n")}
    }
}
`;
}
async function derived() {
  return {
    "SkyState.js": qmlLibrary(await read(join(root, "lib", "skystate.js")), "lib/skystate.js",
      `// import "SkyState.js" as SkyState;  worldEffect.apply(SkyState.uniformsFrom(state, { aspect: width / height, fov, horizon }))\n// state: { sunAlt, sunHa | sunX, moonAlt, moonHa | moonX, moonFrac, moonPhase, cloud, rain, snow, fog, wind, wet, snowCover, seed, lat, lst }`),
    "passersby.js": qmlLibrary(await read(join(root, "lib", "visitors.js")), "lib/visitors.js",
      `// import "passersby.js" as Passersby;  Passersby.drawVisit(context, visit, seconds, { sunElev, calm })`),
    "WorldEffect.qml": qmlWorldEffect(),
  };
}

const dirs = async () => (await Promise.all((await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory() && !/^[_.]|^(lib|tools|dist|docs)$/.test(d.name)).map(async (d) => (await exists(join(root, d.name, "manifest.json"))) ? join(root, d.name) : null))).filter(Boolean).sort();

if (import.meta.url === `file://${process.argv[1]}`) {
  if (flag("--qml")) { // only the desktop's derived files
    await mkdir(join(root, "qml"), { recursive: true });
    for (const [name, text] of Object.entries(await derived())) { await writeFile(join(root, "qml", name), text); console.log(`qml/${name} written`); }
    process.exit(0);
  }
  const only = after("--check");
  const worlds = await Promise.all((only ? [resolve(only)] : await dirs()).map(readWorld));
  let bad = false;
  for (const w of worlds) {
    const listed = w.manifest?.status === "registered";
    if (w.errors.length) { bad ||= listed || !!only; console.error(`${listed || only ? "FAIL" : "draft"} ${basename(w.dir ?? only ?? "?")}\n  ${w.errors.join("\n  ")}`); }
    else console.log(`ok    ${w.id}  ${w.hash.slice(0, 12)}  ${w.manifest.status ?? "draft"}`);
  }
  // SPEC.md must name every uniform of the contract, and nothing that is not in it
  const spec = await read(join(root, "SPEC.md")).catch(() => null);
  if (spec != null) {
    const named = new Set([...spec.matchAll(/`(u[A-Z]\w*)`/g)].map((m) => m[1]));
    const real = new Set([...UNIFORMS.map((u) => u[1]), ...SAMPLERS.map((s) => s[0])]);
    for (const n of real) if (!named.has(n)) { bad = true; console.error(`FAIL  SPEC.md does not document ${n}`); }
    for (const n of named) if (!real.has(n)) { bad = true; console.error(`FAIL  SPEC.md documents ${n}, which the contract does not have`); }
  }
  const qml = await derived(), keep = flag("--check") || flag("--no-registry");
  for (const [name, text] of Object.entries(qml)) {
    const have = await read(join(root, "qml", name)).catch(() => null);
    if (have === text) continue;
    if (keep) { bad = true; console.error(`FAIL  qml/${name} is stale: run tools/build.mjs`); }
    else { await mkdir(join(root, "qml"), { recursive: true }); await writeFile(join(root, "qml", name), text); console.log(`qml/${name} written`); }
  }
  if (bad) process.exit(1);
  if (flag("--check")) process.exit(0);

  const reg = worlds.filter((w) => w.manifest.status === "registered" && !w.errors.length);
  const REGISTRY = {
    spec: 1,
    worlds: reg.map(({ manifest: m, hash }) => ({ id: m.id, name: m.name, tagline: m.tagline, haiku: m.haiku, description: m.description, prompt: m.prompt, music: m.music, tier: m.tier ?? 1, calmFps: m.calmFps ?? 8, visitors: m.visitors ?? ANYWHERE, bake: m.bake === "frame" ? { size: "frame" } : m.bake ? { size: m.bake.size, wrap: m.bake.wrap ?? "clamp" } : false, composition: m.composition, preview: m.preview ?? null, hash })),
  };
  const json = JSON.stringify(REGISTRY, null, 2) + "\n";
  if (!flag("--no-registry")) {
    await writeFile(join(root, "registry.json"), json);
    await writeFile(join(root, "registry.js"), `// Generated by tools/build.mjs from each World's manifest.json. Do not edit by hand.\nexport const REGISTRY = ${json.trimEnd()};\n`);
    console.log(`registry: ${reg.map((w) => w.id).join(", ")}`);
  }

  const dist = after("--dist");
  if (dist) {
    for (const d of ["web", "qt"]) await mkdir(join(resolve(dist), d), { recursive: true });
    for (const w of worlds.filter((x) => !x.errors.length)) for (const dialect of ["web", "qt"]) {
      await writeFile(join(resolve(dist), dialect, `${w.id}.frag`), assemble({ source: w.world, lib, dialect, entry: "world" }));
      if (w.manifest.bake === "frame") await writeFile(join(resolve(dist), dialect, `${w.id}.bake.frag`), assemble({ source: w.world, lib, dialect, entry: "keep" }));
      if (w.bake) await writeFile(join(resolve(dist), dialect, `${w.id}.bake.frag`), assemble({ source: w.bake, lib, dialect, entry: "bake" }));
    }
    for (const name of ["backdrop", "veil"]) { // the engine's own two passes, for hosts that have no sky of their own
      const src = await read(join(root, "lib", `${name}.frag`));
      for (const dialect of ["web", "qt"]) await writeFile(join(resolve(dist), dialect, `_${name}.frag`), assemble({ source: src, lib, dialect, entry: "world" }));
    }
    // the rule for today's World as a QML library: the very lines of index.js, minus the module syntax
    const rule = (await read(join(root, "index.js"))).replace(/^import .*$/m, "").replace(/^export const WORLDS.*$/m, "").replace(/^export const byId.*$/m, "")
      .replace(/registry = WORLDS/g, "registry").replace(/^export /gm, "");
    if (/\b(import|export)\b/.test(rule.replace(/\/\/.*$/gm, ""))) throw new Error("index.js has module syntax the QML library cannot carry");
    await mkdir(join(resolve(dist), "qml"), { recursive: true });
    await writeFile(join(resolve(dist), "qml", "today.js"), `.pragma library\n// Generated from worlds/index.js by tools/build.mjs. Do not edit by hand.\n// import "today.js" as Today;  Today.worldOfDay(new Date(), registry.worlds).id\n${rule}`);
    await writeFile(join(resolve(dist), "qml", "registry.json"), json);
    for (const [name, text] of Object.entries(qml)) await writeFile(join(resolve(dist), "qml", name), text);
    console.log(`shaders: ${resolve(dist)}/{web,qt}/   desktop rule: ${resolve(dist)}/qml/today.js`);
  }
}
