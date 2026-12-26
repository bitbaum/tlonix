// One World source, two dialects. The World's body is dialect-neutral GLSL (the common subset of
// GLSL ES 3.00 and Vulkan-style GLSL 4.40); this module wraps it for the browser (WebGL2) or for
// Qt's shader baker (qsb), and inlines the shared library. Used by engine.js in the browser and by
// tools/build.mjs under node: the same code path, so the two outputs cannot drift.

// The uniform contract, in one place. SPEC.md documents it; tools/build.mjs checks the two agree.
export const UNIFORMS = [
  ["vec2", "uResolution", "frame size in pixels"],
  ["float", "uTime", "seconds, slow clock; frozen for stills"],
  ["float", "uSeed", "0..1, constant for one day (and one World)"],
  ["float", "uTier", "quality tier: 0 low, 1 mid, 2 high"],
  ["float", "uHorizon", "height of the horizon in the frame, 0 bottom .. 1 top"],
  ["float", "uFov", "tan of half the vertical field of view of the standard camera"],
  ["float", "uAspect", "width / height"],
  ["vec3", "uSunDir", "unit vector to the sun (x right, y up, z into the screen)"],
  ["vec3", "uMoonDir", "unit vector to the Moon"],
  ["vec3", "uKeyDir", "unit vector to the dominant light: sun by day, Moon by night"],
  ["vec3", "uSunColor", "direct sunlight, linear RGB times intensity; 0 once it has set"],
  ["vec3", "uMoonColor", "direct moonlight, linear RGB times intensity (eye-adapted)"],
  ["vec3", "uKeyColor", "the dominant light's colour times intensity"],
  ["vec3", "uAmbient", "light from the whole sky dome, linear"],
  ["vec3", "uSkyZenith", "sky colour overhead, linear"],
  ["vec3", "uSkyHorizon", "sky colour at the horizon, linear: what distance fades into"],
  ["vec3", "uSunGlow", "the warm glow around the sun's azimuth at low sun, linear"],
  ["float", "uSunElev", "the sun's elevation in degrees (negative below the horizon)"],
  ["float", "uNight", "0 by day .. 1 in full night"],
  ["float", "uMoonPhase", "0 new, 0.5 full, 1 new again"],
  ["float", "uMoonIllum", "the lit fraction of the Moon's disc, 0..1"],
  ["float", "uCloud", "cloud cover 0..1"],
  ["float", "uRain", "rain 0..1"],
  ["float", "uSnow", "snowfall 0..1"],
  ["float", "uFog", "fog 0..1"],
  ["vec2", "uWind", "wind: x to the right, y into the screen; length 0..1"],
  ["float", "uWet", "how wet surfaces are, 0..1 (lingers after rain)"],
  ["float", "uSnowCover", "how much snow has settled, 0..1 (lingers after snowfall)"],
  ["vec4", "uPointer", "xy pointer in frame units (0..1, y up), z 1 while present, w seconds since it moved"],
  ["float", "uSkyTex", "1 when uSky holds the host's real sky, 0 when the World must use skyColor()"],
  ["mat4", "uCelestial", "rotation from equatorial coordinates to view space (upper 3x3)"],
];
export const SAMPLERS = [
  ["uSky", "the sky as it is on screen behind the World, frame-aligned, display sRGB"],
  ["uBake", "this World's own bake pass (bake.frag), rendered once per seed"],
];

const INCLUDE = /^[ \t]*#include[ \t]+<([\w.-]+)>[ \t]*$/gm;

// Inline `#include <name>` lines, each chunk once; lib(name) returns the chunk's text.
export function inline(source, lib, seen = new Set()) {
  return source.replace(INCLUDE, (_, name) => {
    if (seen.has(name)) return `// (already included: ${name})`;
    seen.add(name);
    const chunk = lib(name);
    if (chunk == null) throw new Error(`worlds: unknown include <${name}>`);
    return `// ---- <${name}> ----\n${inline(chunk, lib, seen)}\n// ---- </${name}> ----`;
  });
}
export function includesOf(source) {
  return [...source.matchAll(INCLUDE)].map((m) => m[1]);
}

const HEAD = {
  web: () => [
    "#version 300 es",
    "precision highp float;",
    "precision highp int;",
    "precision highp sampler2D;",
    "#define W_WEB 1",
    ...UNIFORMS.map(([t, n]) => `uniform ${t} ${n};`),
    ...SAMPLERS.map(([n]) => `uniform sampler2D ${n};`),
    "out vec4 fragColor;",
    "vec4 wSky(vec2 uv) { return texture(uSky, uv); }",
    "vec4 wBake(vec2 uv) { return texture(uBake, uv); }",
    "vec4 wBakeLod(vec2 uv, float lod) { return textureLod(uBake, uv, lod); }",
  ],
  // Qt 6 ShaderEffect: one std140 block at binding 0 that begins with qt_Matrix and qt_Opacity,
  // samplers from binding 1, texture coordinates with y pointing down.
  qt: () => [
    "#version 440",
    "#define W_QT 1",
    "layout(location = 0) in vec2 qt_TexCoord0;",
    "layout(location = 0) out vec4 fragColor;",
    "layout(std140, binding = 0) uniform buf {",
    "    mat4 qt_Matrix;",
    "    float qt_Opacity;",
    ...UNIFORMS.map(([t, n]) => `    ${t} ${n};`),
    "};",
    ...SAMPLERS.map(([n], i) => `layout(binding = ${i + 1}) uniform sampler2D ${n};`),
    "vec4 wSky(vec2 uv) { return texture(uSky, vec2(uv.x, 1.0 - uv.y)); }",
    "vec4 wBake(vec2 uv) { return texture(uBake, vec2(uv.x, 1.0 - uv.y)); }",
    "vec4 wBakeLod(vec2 uv, float lod) { return textureLod(uBake, vec2(uv.x, 1.0 - uv.y), lod); }",
  ],
};
const MAIN = {
  // entry is the function the pass defines: world(uv) for the picture, bake(uv) for the bake
  web: (entry) => `void main() { fragColor = ${entry}(gl_FragCoord.xy / uResolution); }`,
  qt: (entry) => entry === "world"
    ? "void main() { fragColor = world(vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y)) * qt_Opacity; }"
    : `void main() { fragColor = ${entry}(vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y)); }`,
};

// source: the pass's GLSL; dialect: "web" | "qt"; entry: "world" | "bake" | any vec4 f(vec2)
export function assemble({ source, lib, dialect = "web", entry = "world" }) {
  if (!HEAD[dialect]) throw new Error(`worlds: unknown dialect ${dialect}`);
  return [...HEAD[dialect](), inline(source, lib), MAIN[dialect](entry), ""].join("\n");
}

// The chunks of the shared library, by include name.
export const LIB_CHUNKS = ["hash", "noise", "sdf", "camera", "color", "sky", "light", "march", "land", "post"];
