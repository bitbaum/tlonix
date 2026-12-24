// Tlonix Worlds: the web runtime. A World is one fragment shader with a standard interface
// (worlds/SPEC.md); this module compiles it for WebGL2, feeds it the real sky, and keeps it cheap.
//
//   import { mount } from "./worlds/engine.js";
//   const world = await mount(canvas, { world: "lake", tier: "auto" });
//   skyEl.addEventListener("sky:state", (e) => world.setSky(fromSiteSky(e.detail, frame)));
//
// No dependencies. The canvas is transparent wherever the World is empty, so the host's sky shows
// through; pass { backdrop: true } to have the engine draw a plain real sky of its own behind it.

import { assemble, includesOf, UNIFORMS } from "./lib/assemble.js";
import { skyAt, uniformsFrom, fromSiteSky, WEATHER, MOMENTS, daySeed } from "./lib/skystate.js";
import { WORLDS, worldOfDay, byId, utcDay } from "./index.js";

export { skyAt, uniformsFrom, fromSiteSky, WEATHER, MOMENTS, daySeed, WORLDS, worldOfDay, byId, utcDay };

const BASE = new URL("./", import.meta.url).href;
// What a tier costs: the share of the frame's pixels that are shaded, and the frame rate aimed at.
// Step counts and octaves fall inside the shader (uTier); resolution and rate fall here.
export const TIERS = [
  { scale: 0.5, fps: 20 },
  { scale: 0.75, fps: 30 },
  { scale: 1.0, fps: 30 },
];
// Milliseconds of GPU time one frame of a World may take before the engine steps down a tier,
// and the time under which it may step up. At tier 0 above BAKE_MS the World is baked: drawn
// only when the sky has changed, never on a clock.
export const BUDGET_MS = 12, HEADROOM_MS = 4, BAKE_MS = 28;

const VERT = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const BLIT = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uSize; out vec4 o;
void main() { o = texture(uTex, gl_FragCoord.xy / uSize); }`;

// A phone may take the graphics context away at any moment. It is taken back once; a second loss in
// front of the visitor means this device cannot carry a World, and the still picture stays.
const MAX_LOSSES = 2;
let losses = 0;

const textCache = new Map();
function text(url) {
  if (!textCache.has(url)) textCache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`worlds: ${url} ${r.status}`); return r.text(); }));
  return textCache.get(url);
}
// the library chunks a source needs, fetched (once) with their own includes
async function libFor(sources, base) {
  const chunks = {}, want = sources.flatMap(includesOf);
  while (want.length) {
    const name = want.pop();
    if (name in chunks) continue;
    chunks[name] = await text(`${base}lib/${name}.glsl`);
    want.push(...includesOf(chunks[name]));
  }
  return (name) => chunks[name];
}

//   opts: world (id, URL or loaded World; default today's), tier (0 | 1 | 2 | "auto"), backdrop (draw
//   a plain real sky behind the World), maxDpr (1.5), driven (the host calls render(t) itself), time
//   (freeze the clock), still, seed, fps, pointer, onTier(tier, { ms, baked }), sky (the first state)

// Everything a World is, as text: { manifest, world, bake }. `world` may be an id from the registry,
// a URL of a World directory, or an object already holding { manifest, world, bake }.
export async function loadWorld(world, base = BASE) {
  if (typeof world === "object" && world.world) return world;
  const dir = /[/:]/.test(world) ? world.replace(/\/?$/, "/") : `${base}${world}/`;
  const manifest = await text(`${dir}manifest.json`).then(JSON.parse);
  const [src, bake] = await Promise.all([text(`${dir}world.frag`), manifest.bake ? text(`${dir}bake.frag`) : null]);
  return { manifest, world: src, bake, dir };
}

export async function mount(canvas, opts = {}) {
  const o = { world: worldOfDay().id, tier: "auto", backdrop: false, maxDpr: 1.5, base: BASE, pointer: false, time: null, ...opts };
  const reduce = () => o.still ?? (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const W = await loadWorld(o.world, o.base);
  const man = W.manifest;
  const handle = { manifest: man, mode: "webgl2", error: null };

  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power", preserveDrawingBuffer: !!o.preserve });
  if (!gl) return fallback(canvas, W, handle, "WebGL2 is not available");
  if (gl.isContextLost() || losses >= MAX_LOSSES) return fallback(canvas, W, handle, "the graphics context was lost");
  // From here on, not from the end: shaders and the bake are when a weak GPU gives up.
  let lost = false, still = null, onBack = null;
  const onLost = (e) => {
    lost = true;
    if (!document.hidden) losses++;                     // a tab in the background loses its context by the system's thrift, not by our weight
    if (losses < MAX_LOSSES) e.preventDefault();         // this is what asks for it back
    still ||= stillOf(canvas, W, state);
  };
  const onRestored = () => onBack?.();
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const giveUp = (why) => {
    canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
    still?.remove();
    return fallback(canvas, W, handle, why);
  };
  let state = o.sky || skyAt(new Date());

  // ---------------------------------------------------------------- programs
  const sources = [W.world, W.bake, o.backdrop && (await text(`${o.base}lib/backdrop.frag`)), o.backdrop && (await text(`${o.base}lib/veil.frag`))];
  const lib = await libFor(sources.filter(Boolean), o.base);
  let P = null, sky = null, bake = null, tq = null;

  function compile(frag, label) {
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) || "", lines = src.split("\n");
        const where = [...log.matchAll(/ERROR: \d+:(\d+)/g)].slice(0, 6).map((m) => `  ${m[1]}: ${lines[m[1] - 1]?.trim()}`).join("\n");
        throw new Error(`worlds: ${label} does not compile\n${log}\n${where}`);
      }
      gl.attachShader(prog, s); gl.deleteShader(s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`worlds: ${label} does not link\n${gl.getProgramInfoLog(prog)}`);
    const loc = {};
    for (const [, name] of UNIFORMS) loc[name] = gl.getUniformLocation(prog, name);
    for (const name of ["uSky", "uBake", "uTex", "uSize"]) loc[name] = gl.getUniformLocation(prog, name);
    return { prog, loc };
  }
  function target(w, h, float, mips) {
    const tex = gl.createTexture(), fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, float ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, float ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fbo, w, h };
  }
  function build() {
    tq = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    const floatOk = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    P = {
      world: compile(assemble({ source: W.world, lib, dialect: "web", entry: "world" }), `${man.id}/world.frag`),
      bake: W.bake ? compile(assemble({ source: W.bake, lib, dialect: "web", entry: "bake" }), `${man.id}/bake.frag`) : null,
      backdrop: o.backdrop ? compile(assemble({ source: sources[2], lib, dialect: "web", entry: "world" }), "backdrop") : null,
      veil: o.backdrop ? compile(assemble({ source: sources[3], lib, dialect: "web", entry: "world" }), "veil") : null,
      blit: compile(BLIT, "blit"),
    };
    sky = { tex: null, fbo: null, w: 0, h: 0, host: null, hostDirty: false };
    if (!o.backdrop) { // a texture for the host's sky, filled when setSky brings one
      sky.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, sky.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    bake = null;
    if (P.bake) {
      const [bw, bh] = man.bake.size || [1024, 1024];
      bake = { ...target(bw, bh, floatOk, true), seed: null };
      if (man.bake.wrap === "repeat") { gl.bindTexture(gl.TEXTURE_2D, bake.tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); }
    }
    gl.disable(gl.DEPTH_TEST);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  try { build(); } catch (e) { if (!lost) console.error(e); return giveUp(e.message); }

  // ---------------------------------------------------------------- state
  let U = null, hostSkyOn = 0, baking = false, lastT = 0;
  // a phone starts in the middle and is raised if it proves fast; starting at the top is how a weak one is lost
  const start = Math.min(man.tier ?? 1, typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 1 : 2);
  let tier = o.tier === "auto" ? start : o.tier, auto = o.tier === "auto", baked = false;
  let fixedTime = o.time, t0 = performance.now(), dirty = true, raf = 0, last = 0, visible = true, dead = false;
  const pointer = [0.5, 0.5, 0, 99];
  const portrait = () => canvas.height > canvas.width;
  const comp = () => ({ horizon: 0.34, fov: portrait() ? 0.72 : 0.42, ...(man.composition?.[portrait() ? "portrait" : "landscape"] || {}) });

  function refresh() {
    const c = comp();
    U = uniformsFrom(state, { aspect: canvas.width / canvas.height, fov: state.fov ?? c.fov, horizon: state.horizon ?? c.horizon });
    U.uResolution = [canvas.width, canvas.height];
    U.uTier = tier;
    if (o.seed != null) U.uSeed = o.seed;
    dirty = true;
  }
  function resize() {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, o.maxDpr), s = TIERS[tier].scale * (o.scale ?? 1);
    const w = Math.max(2, Math.round((o.width ?? canvas.clientWidth * dpr) * s)), h = Math.max(2, Math.round((o.height ?? canvas.clientHeight * dpr) * s));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (o.backdrop && (sky.w !== w || sky.h !== h)) {
      if (sky.tex) { gl.deleteTexture(sky.tex); gl.deleteFramebuffer(sky.fbo); }
      Object.assign(sky, target(w, h, false, false));
    }
    refresh();
  }

  // useSky / useBake: false while that texture is the one being drawn into
  function setUniforms(p, tSec, useSky = true, useBake = true) {
    gl.useProgram(p.prog);
    const u = { ...U, uTime: tSec, uPointer: pointer, uSkyTex: o.backdrop ? 1 : hostSkyOn };
    for (const [type, name] of UNIFORMS) {
      const l = p.loc[name], v = u[name];
      if (l == null || v == null) continue;
      if (type === "float") gl.uniform1f(l, v);
      else if (type === "vec2") gl.uniform2fv(l, v);
      else if (type === "vec3") gl.uniform3fv(l, v);
      else if (type === "vec4") gl.uniform4fv(l, v);
      else if (type === "mat4") gl.uniformMatrix4fv(l, false, v);
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, useSky ? sky.tex : null); if (p.loc.uSky) gl.uniform1i(p.loc.uSky, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bake && useBake ? bake.tex : null); if (p.loc.uBake) gl.uniform1i(p.loc.uBake, 1);
  }
  const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  function uploadHostSky() {
    const src = sky.host; sky.hostDirty = false;
    if (!src) { hostSkyOn = 0; return; }
    let image = src.canvases ? null : src;
    if (src.canvases) { // several layers and a bleed margin: flatten to one frame-aligned picture
      const first = src.canvases[0], bleed = (src.bleed || 0) * (first.width / (first.clientWidth + 2 * (src.bleed || 0) || first.width));
      const cw = Math.round(first.width - 2 * bleed), ch = Math.round(first.height - 2 * bleed);
      sky.flat ||= document.createElement("canvas");
      if (sky.flat.width !== cw || sky.flat.height !== ch) { sky.flat.width = cw; sky.flat.height = ch; }
      const cx = sky.flat.getContext("2d");
      cx.fillStyle = src.background || "#000"; cx.fillRect(0, 0, cw, ch);
      for (const c of src.canvases) cx.drawImage(c, bleed, bleed, cw, ch, 0, 0, cw, ch);
      image = sky.flat;
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    hostSkyOn = 1;
  }

  // The bake pass, once per seed. It may be heavy (the neuron forest walks four trees for every one of four
  // million texels), and a phone whose GPU is handed all of it at once is reset by its driver: the context is
  // lost. So it is drawn in tiles, a few at a time, and the next few wait until the GPU has finished the last.
  const n = Math.max(16, man.bake?.tiles ?? 4);
  function bakeTiles(from, to) {
    const tw = Math.ceil(bake.w / n), th = Math.ceil(bake.h / n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, bake.fbo); gl.viewport(0, 0, bake.w, bake.h); gl.disable(gl.BLEND);
    setUniforms(P.bake, 0, true, false); gl.uniform2f(P.bake.loc.uResolution, bake.w, bake.h);
    gl.enable(gl.SCISSOR_TEST);
    for (let k = from; k < to; k++) { gl.scissor((k % n) * tw, Math.floor(k / n) * th, tw, th); quad(); }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function bakeDone(seed) {
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bake.tex); gl.generateMipmap(gl.TEXTURE_2D);
    bake.seed = seed;
  }
  const finished = (sync) => new Promise((done) => {
    const ask = () => (lost || dead || gl.isContextLost() || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED ? done() : setTimeout(ask, 6));
    setTimeout(ask, 0);
  });
  async function bakeSoftly() {
    if (!bake || lost) return;
    const seed = U.uSeed, mine = bake;
    baking = true;
    for (let k = 0, few = 1; k < n * n && !lost && !dead; ) {
      const to = Math.min(n * n, k + few), a = performance.now();
      bakeTiles(k, to); k = to;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
      if (sync) { await finished(sync); gl.deleteSync(sync); }
      const ms = performance.now() - a;
      few = ms < 16 ? Math.min(32, few * 2) : ms > 40 ? Math.max(1, few >> 1) : few;
    }
    if (mine !== bake) return; // lost and rebuilt meanwhile: that bake is another's
    if (!lost && !dead) bakeDone(seed);
    baking = false;
  }

  function draw(tSec) {
    lastT = tSec;
    if (lost || dead || baking) return;
    if (bake && bake.seed !== U.uSeed) { bakeSoftly().then(() => { if (!lost && !dead) { dirty = true; if (o.driven) draw(lastT); else kick(); } }); return; } // another day
    if (sky.hostDirty) uploadHostSky();
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (o.backdrop) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sky.fbo); gl.disable(gl.BLEND);
      setUniforms(P.backdrop, tSec, false); quad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(P.blit.prog); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sky.tex);
      gl.uniform1i(P.blit.loc.uTex, 0); gl.uniform2f(P.blit.loc.uSize, canvas.width, canvas.height); quad();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    if (!o.skyOnly) { setUniforms(P.world, tSec); quad(); }
    if (o.backdrop && (U.uRain > 0.01 || U.uSnow > 0.01) && !o.noVeil) { setUniforms(P.veil, tSec); quad(); }
    gl.disable(gl.BLEND);
    dirty = false;
  }

  // ---------------------------------------------------------------- measuring, and choosing a tier
  const probe = { samples: [], pending: null, frames: 0, settled: !auto, raised: false, ms: null };
  function measure(fn) {
    if (probe.settled && !o.measure) return fn();
    if (tq) {
      if (probe.pending) {
        const q = probe.pending;
        if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
          if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) sample(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
          gl.deleteQuery(q); probe.pending = null;
        } else return fn();
      }
      const q = gl.createQuery();
      gl.beginQuery(tq.TIME_ELAPSED_EXT, q); fn(); gl.endQuery(tq.TIME_ELAPSED_EXT);
      probe.pending = q;
    } else { // no timer queries: block on one pixel, which is exact enough for a one-second calibration
      const a = performance.now(); fn();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      sample(performance.now() - a);
    }
  }
  function sample(ms) {
    if (++probe.frames <= 2) return; // the first frames pay for compilation
    probe.samples.push(ms);
    const enough = probe.samples.length >= 12 || performance.now() - probe.since > 1000;
    if (!enough || probe.samples.length < 4) return;
    const sorted = [...probe.samples].sort((a, b) => a - b), med = sorted[sorted.length >> 1];
    probe.ms = med; probe.samples = []; probe.frames = 0; probe.since = performance.now();
    if (probe.settled) return;
    const top = Math.min(2, man.maxTier ?? 2);
    if (med > BUDGET_MS && tier > 0) setTier(tier - 1, true), (probe.raised = true);
    else if (med > BAKE_MS && tier === 0) { baked = true; probe.settled = true; }
    else if (med < HEADROOM_MS && tier < top && !probe.raised) setTier(tier + 1, true);
    else probe.settled = true;
    if (probe.settled) o.onTier?.(tier, { ms: med, baked });
  }
  function setTier(n, keepAuto) {
    tier = Math.max(0, Math.min(2, n | 0));
    if (!keepAuto) { auto = false; probe.settled = true; baked = false; }
    resize();
  }

  // ---------------------------------------------------------------- the clock
  const now = () => (fixedTime != null ? fixedTime : ((performance.now() - t0) / 1000) % 3600);
  function frame(ts) {
    raf = 0;
    if (dead) return;
    const still = reduce() || fixedTime != null || baked;
    const due = ts - last >= 1000 / (o.fps ?? TIERS[tier].fps) - 2;
    if ((still && dirty) || (!still && due)) { last = ts; measure(() => draw(still && fixedTime == null ? 37 : now())); }
    if (visible && (!still || dirty || !probe.settled)) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!o.driven && !raf && visible && !dead && !lost) raf = requestAnimationFrame(frame); };

  const onVis = () => { visible = !document.hidden && onScreen; kick(); };
  let onScreen = true;
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; onVis(); }) : null;
  io?.observe(canvas);
  document.addEventListener("visibilitychange", onVis);
  const ro = typeof ResizeObserver === "function" && !o.width ? new ResizeObserver(() => { resize(); kick(); }) : null;
  ro?.observe(canvas);
  // The context came back empty: everything is made again, one tier gentler, and only a World that is
  // drawn takes the still picture's place.
  onBack = async () => {
    if (dead || losses >= MAX_LOSSES) return;
    const host = sky?.host;
    lost = false; baking = false; probe.pending = null; probe.settled = true; auto = false;
    tier = Math.max(0, tier - 1);
    try {
      build(); sky.host = host ?? null; sky.hostDirty = !!host;
      resize(); await bakeSoftly();
      if (lost || dead) return;
      draw(lastT); still?.remove(); still = null; kick();
    } catch (err) { handle.error = err.message; }
  };
  const onMove = (e) => { const r = canvas.getBoundingClientRect(); pointer[0] = (e.clientX - r.left) / r.width; pointer[1] = 1 - (e.clientY - r.top) / r.height; pointer[2] = 1; dirty = true; kick(); };
  const onLeave = () => { pointer[2] = 0; dirty = true; kick(); };
  if (o.pointer) { canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerleave", onLeave); }

  // ---------------------------------------------------------------- the handle
  Object.assign(handle, {
    // The sky as the host knows it (worlds/SPEC.md, "Sky state"). Partial updates merge.
    // state.source: a canvas, image or { canvases, bleed } holding the sky as drawn; re-read on every call that carries it.
    setSky(s) {
      const { source, ...rest } = s || {};
      state = { ...state, ...rest };
      if (source !== undefined && !o.backdrop) { sky.host = source; sky.hostDirty = true; }
      still?.setSky(state);
      refresh(); kick();
    },
    // seconds on the World's slow clock; a number freezes it there (stills, tests), null lets it run
    setTime(t) { fixedTime = t; dirty = true; kick(); },
    setTier(n) { if (n === "auto") { auto = true; probe.settled = false; probe.raised = false; probe.since = performance.now(); } else setTier(n); kick(); },
    resize(w, h) { if (w) { o.width = w; o.height = h; } resize(); still?.paint(); kick(); },
    // draw one frame now, synchronously (tests, previews, the still for reduced motion); a host that
    // passed { driven: true } calls this from its own clock instead of the engine keeping one
    render(t) { const at = t ?? (fixedTime != null ? fixedTime : now()); if (!o.driven) draw(at); else if (!baked || dirty) measure(() => draw(at)); },
    // where words may stand over this World in the frame's present shape: [[x, y], ...] as fractions
    // from the top left, best first (manifest.composition.<shape>.safe)
    safe: () => comp().safe || [[0.06, 0.12]],
    stats: () => ({ tier, baked, ms: probe.ms, width: canvas.width, height: canvas.height, settled: probe.settled }),
    gl,
    destroy() {
      dead = true; cancelAnimationFrame(raf); still?.remove(); still = null;
      io?.disconnect(); ro?.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored);
      canvas.removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerleave", onLeave);
      for (const p of Object.values(P)) if (p) gl.deleteProgram(p.prog);
      if (sky.tex) gl.deleteTexture(sky.tex);
      if (sky.fbo) gl.deleteFramebuffer(sky.fbo);
      if (bake) { gl.deleteTexture(bake.tex); gl.deleteFramebuffer(bake.fbo); }
    },
  });
  Object.defineProperties(handle, { tier: { get: () => tier }, uniforms: { get: () => U } });
  probe.since = performance.now();
  resize();
  await bakeSoftly();
  kick();
  return handle;
}

// No WebGL2, or a shader that would not compile: show the World's preview picture instead, and say so.
// The picture is painted at dusk; it is graded by the real sun, so the still keeps the hour too: by day
// cooled and lifted towards a blue sky, after dark lowered into night.
function fallback(canvas, W, handle, why) {
  const still = stillOf(canvas, W);
  Object.assign(handle, { mode: "fallback", error: why, setTime() {}, setTier() {}, render() {}, stats: () => ({ tier: -1 }), tier: -1 });
  handle.setSky = still.setSky;
  handle.safe = () => W.manifest.composition?.[canvas.clientHeight > canvas.clientWidth ? "portrait" : "landscape"]?.safe || [[0.06, 0.12]];
  handle.resize = still.paint;
  handle.destroy = still.remove;
  return handle;
}

// The picture is drawn on a canvas of its own, right after the World's: a canvas that ever had a WebGL
// context can never be drawn on in 2D, and one whose context is lost is painted white by the browser. The
// World's canvas is marked data-still while the picture stands in for it (css/sky.css hides one, shows the other).
function stillOf(world, W, sky) {
  const canvas = document.createElement("canvas");
  canvas.className = "world-still";
  canvas.setAttribute("aria-hidden", "true");
  world.after(canvas);
  world.dataset.still = "";
  let sunAlt = typeof sky?.sunAlt === "number" ? sky.sunAlt : null;
  const img = new Image();
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const paint = () => {
    const cx = canvas.getContext("2d"); if (!cx || !img.naturalWidth) return;
    const w = (canvas.width = canvas.clientWidth || canvas.width), h = (canvas.height = canvas.clientHeight || canvas.height);
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    // 0 at dusk (the picture as painted), towards 1 by full day (sun 12 degrees up) or by full night (12 degrees down)
    const day = sunAlt == null ? 0 : clamp01((sunAlt - 2) / 10), night = sunAlt == null ? 0 : clamp01((-sunAlt - 2) / 10);
    cx.save();
    cx.filter = `brightness(${(1 + 0.22 * day) * (1 - 0.55 * night)}) saturate(${1 - 0.45 * day - 0.4 * night})`;
    cx.drawImage(img, (w - iw) / 2, h - ih, iw, ih); // anchored to the ground
    cx.filter = "none";
    if (day > 0) { cx.globalCompositeOperation = "color"; cx.fillStyle = `rgba(128, 166, 214, ${0.55 * day})`; cx.fillRect(0, 0, w, h); }
    if (night > 0) { cx.globalCompositeOperation = "multiply"; cx.fillStyle = `rgba(40, 52, 96, ${0.5 * night})`; cx.fillRect(0, 0, w, h); }
    // by day and by night the painted dusk sky steps aside above the horizon: the real sky behind shows (its stars)
    const open = Math.max(day, night);
    if (open > 0) {
      const c = W.manifest.composition?.[h > w ? "portrait" : "landscape"] || {}, y = h * (1 - (c.horizon ?? 0.34));
      // a long soft fade, so what stands tall above the horizon thins into the sky like haze rather than being cut
      const top = y - h * 0.5, g = cx.createLinearGradient(0, top, 0, y);
      g.addColorStop(0, `rgba(0, 0, 0, ${0.92 * open})`); g.addColorStop(0.55, `rgba(0, 0, 0, ${0.5 * open})`); g.addColorStop(1, "rgba(0, 0, 0, 0)");
      cx.globalCompositeOperation = "destination-out";
      cx.fillStyle = `rgba(0, 0, 0, ${0.92 * open})`; cx.fillRect(0, 0, w, Math.max(0, top));
      cx.fillStyle = g; cx.fillRect(0, top, w, y - top);
    }
    cx.restore();
  };
  canvas.addEventListener("contextrestored", paint); // a GPU that restarts empties 2D canvases too
  // a tall frame takes the tall still (SPEC section 9: preview-portrait.jpg), the wide one if there is none
  const tall = world.clientHeight > world.clientWidth && W.manifest.preview?.replace(/(\.\w+)$/, "-portrait$1");
  if (W.manifest.preview && W.dir) { img.onload = paint; img.onerror = () => { img.onerror = null; img.src = W.dir + W.manifest.preview; }; img.src = W.dir + (tall || W.manifest.preview); }
  return {
    paint,
    setSky(s) { if (s && typeof s.sunAlt === "number" && s.sunAlt !== sunAlt) { sunAlt = s.sunAlt; paint(); } },
    remove() { img.onload = img.onerror = null; canvas.remove(); delete world.dataset.still; },
  };
}
