.pragma library
// Generated from worlds/lib/skystate.js by tools/build.mjs. Do not edit by hand.
// import "SkyState.js" as SkyState;  worldEffect.apply(SkyState.uniformsFrom(state, { aspect: width / height, fov, horizon }))
// state: { sunAlt, sunHa | sunX, moonAlt, moonHa | moonX, moonFrac, moonPhase, cloud, rain, snow, fog, wind, wet, snowCover, seed, lat, lst }
// The real sky as numbers a World can use. Two steps, kept apart on purpose:
//   skyAt(date, place, weather)  astronomy: where the sun and Moon are, the phase, the sidereal time
//   uniformsFrom(state, frame)   light: the uniform values of worlds/SPEC.md, derived from that state
// A host that already draws a sky (the site's js/sky.js, the desktop's Sky.qml) supplies its own state
// and only needs the second step. Low-precision formulae: errors well under a degree.

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const norm360 = (a) => ((a % 360) + 360) % 360;
const signed180 = (a) => norm360(a + 180) - 180;

const WEATHER = {
  clear: { cloud: 0.04, rain: 0, snow: 0, fog: 0, wind: 0.08 },
  thin: { cloud: 0.36, rain: 0, snow: 0, fog: 0, wind: 0.12 },
  cloudy: { cloud: 0.72, rain: 0, snow: 0, fog: 0.05, wind: 0.2 },
  rain: { cloud: 0.9, rain: 0.7, snow: 0, fog: 0.18, wind: 0.3, wet: 1 },
  snow: { cloud: 0.78, rain: 0, snow: 0.7, fog: 0.22, wind: 0.15, snowCover: 0.85 },
  fog: { cloud: 0.3, rain: 0, snow: 0, fog: 1, wind: 0.03, wet: 0.25 },
  wind: { cloud: 0.35, rain: 0, snow: 0, fog: 0, wind: 0.8 },
};

function sunRaDec(J) {
  const n = J - 2451545, L = norm360(280.46 + 0.9856474 * n), g = norm360(357.528 + 0.9856003 * n) * D2R;
  const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R, eps = (23.439 - 4e-7 * n) * D2R;
  return { ra: norm360(Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) * R2D), dec: Math.asin(Math.sin(eps) * Math.sin(lam)) * R2D, lam: lam * R2D };
}
function moonRaDec(J) {
  const d = J - 2451545, L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * D2R, F = (93.272 + 13.22935 * d) * D2R;
  const lam = (L + 6.289 * Math.sin(M)) * D2R, bet = 5.128 * Math.sin(F) * D2R, eps = 23.439 * D2R;
  const x = Math.cos(bet) * Math.cos(lam), y = Math.cos(eps) * Math.cos(bet) * Math.sin(lam) - Math.sin(eps) * Math.sin(bet), z = Math.sin(eps) * Math.cos(bet) * Math.sin(lam) + Math.cos(eps) * Math.sin(bet);
  return { ra: norm360(Math.atan2(y, x) * R2D), dec: Math.asin(z) * R2D, lam: norm360(lam * R2D) };
}
function altAz(ra, dec, lat, lst) {
  const H = (lst - ra) * D2R, la = lat * D2R, de = dec * D2R;
  const alt = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(H));
  const az = Math.atan2(-Math.cos(de) * Math.sin(H), Math.cos(la) * Math.sin(de) - Math.sin(la) * Math.cos(de) * Math.cos(H));
  return { alt: alt * R2D, az: norm360(az * R2D), ha: signed180(lst - ra) };
}

// Astronomy for a moment and a place. weather: a name from WEATHER or an object of its fields.
function skyAt(date = new Date(), { lat = 47.38, lon = 8.54 } = {}, weather = "clear") {
  const J = date.getTime() / 86400000 + 2440587.5;
  const lst = norm360(280.46061837 + 360.98564736629 * (J - 2451545) + lon);
  const s = sunRaDec(J), m = moonRaDec(J);
  const sun = altAz(s.ra, s.dec, lat, lst), moon = altAz(m.ra, m.dec, lat, lst);
  const elong = norm360(m.lam - s.lam); // 0 new, 180 full
  const wx = typeof weather === "string" ? WEATHER[weather] || WEATHER.clear : weather;
  return Object.assign({
    date, lat, lon, lst,
    sunAlt: sun.alt, sunAz: sun.az, sunHa: sun.ha,
    moonAlt: moon.alt, moonAz: moon.az, moonHa: moon.ha,
    moonPhase: elong / 360, moonFrac: (1 - Math.cos(elong * D2R)) / 2,
    // wet and snowCover are named even when unknown (null: derive them), so a state replaces the last one whole
    sunX: null, moonX: null,   // where the host draws them across the frame, when it has its own sky (null: from the hour angle)
    sunY: null, moonY: null,   // and how high in the frame (0 bottom .. 1 top), when the host's sky is a drawing on its own scale
    cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.1, wet: null, snowCover: null, }, wx, {
    // a World is new each day: the seed is the UTC day number, hashed to 0..1
    seed: daySeed(date),
  });
}
// The day's seed, 0..1 (uSeed): one value per UTC day, from integer arithmetic only, so the site and
// the desktop grow the same forest on the same day. The same lines as seedOfDay in ../index.js.
function daySeed(date = new Date()) {
  const str = `seed:${Math.floor(date.getTime() / 86400000)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// The moment on `date`'s day when the sun stands at `alt` degrees, before (rising) or after noon.
// For previews: "dawn" and "dusk" are sun heights, not clock times.
function whenSunAt(date, place, alt, rising) {
  const noon = new Date(date); noon.setHours(12, 0, 0, 0);
  let best = null;
  for (let min = 0; min <= 720; min += 2) {
    const d = new Date(+noon + (rising ? -min : min) * 60000), a = skyAt(d, place).sunAlt;
    if (!best || Math.abs(a - alt) < best.err) best = { d, err: Math.abs(a - alt) };
  }
  return best.d;
}
const MOMENTS = {
  dawn: (date, place) => whenSunAt(date, place, 1.5, true),
  morning: (date, place) => whenSunAt(date, place, 12, true),
  noon: (date) => { const d = new Date(date); d.setHours(12, 30, 0, 0); return d; },
  golden: (date, place) => whenSunAt(date, place, 5, false),
  dusk: (date, place) => whenSunAt(date, place, -3.5, false),
  night: (date, place) => whenSunAt(date, place, -30, false),
};

// sRGB 0..255 keyframes over the sun's elevation, interpolated in linear light.
const lin = (c) => c.map((v) => Math.pow(v / 255, 2.2));
function keys(table, e) {
  if (e <= table[0][0]) return lin(table[0][1]);
  for (let i = 0; i < table.length - 1; i++) {
    if (e <= table[i + 1][0]) {
      const t = smooth(table[i][0], table[i + 1][0], e), a = lin(table[i][1]), b = lin(table[i + 1][1]);
      return a.map((v, k) => v + (b[k] - v) * t);
    }
  }
  return lin(table[table.length - 1][1]);
}
const ZENITH = [[-18, [4, 6, 14]], [-12, [8, 13, 32]], [-6, [20, 32, 72]], [-2, [38, 56, 104]], [2, [62, 92, 148]], [8, [84, 122, 176]], [30, [88, 138, 200]], [60, [70, 124, 200]]];
const HORIZON = [[-18, [10, 13, 26]], [-12, [24, 26, 52]], [-6, [72, 60, 94]], [-2, [150, 112, 122]], [2, [204, 166, 152]], [8, [216, 202, 190]], [30, [206, 220, 236]], [60, [196, 216, 238]]];
const GLOW = [[-18, [0, 0, 0]], [-12, [70, 26, 46]], [-6, [226, 104, 66]], [-1, [255, 146, 64]], [4, [255, 186, 116]], [15, [200, 176, 150]], [40, [60, 60, 60]]];
const SUN = [[-1, [255, 104, 44]], [3, [255, 150, 82]], [8, [255, 196, 140]], [18, [255, 226, 190]], [40, [255, 244, 228]]];

// The weather as it is drawn. By day as it is. By night Tlonix keeps the stars: the cover opens, and fog
// lies low, so an overcast night still has a sky (the desktop says in words what the weather is).
function drawnWeather(cloud, fog, e) {
  const night = smooth(-3, -14, e);
  return { cloud: cloud + (Math.min(cloud, 0.34 + 0.2 * cloud) - cloud) * night, fog: fog * (1 - 0.6 * night) };
}

// Where the light comes from by day. The Sun is always drawn in front of us, or nobody would see it; lit
// from there, everything would turn us its shadow side. So by day the light stands beside us, on the side of
// the picture the Sun is on, high and a little behind: a photographer's Sun. At sunrise, at sunset and at
// night the light is the one that is seen, and everything stands against it.
function besideUs(dir, sunX, e) {
  const day = smooth(4, 13, e), side = -1 + 2 * smooth(0.44, 0.56, sunX), b = [0.74 * side, 0.62 + 0.16 * (1 - Math.abs(side)), -0.42];
  // past the day's first hour it comes round over the top, never through the ground
  const v = dir.map((x, i) => x + (b[i] - x) * day);
  v[1] = Math.max(v[1], 0.03);
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
}

// From a state to the uniform values. frame: { aspect, fov, horizon }.
// The sun's place across the frame follows the host: state.sunX (0..1) when the host draws its own
// sky, else the desktop's mapping of the hour angle, which keeps the low sun in the picture.
function uniformsFrom(s, { aspect = 16 / 9, fov = 0.42, horizon = 0.34 } = {}) {
  const dirAt = (x, alt) => {
    const az = Math.atan((x - 0.5) * 2 * aspect * fov), a = alt * D2R;
    return [Math.cos(a) * Math.sin(az), Math.sin(a), Math.cos(a) * Math.cos(az)];
  };
  const xOf = (ha) => 0.5 + clamp(ha / 110, -1, 1) * 0.38;
  const sunX = s.sunX ?? xOf(s.sunHa ?? 0), moonX = s.moonX ?? xOf(s.moonHa ?? 40);
  const e = s.sunAlt, { cloud, fog } = drawnWeather(s.cloud ?? 0, s.fog ?? 0, e);
  const night = smooth(-3, -14, e);
  const veil = 1 - 0.88 * Math.pow(cloud, 1.5) - 0.5 * fog * (1 - cloud); // how much direct light gets through

  const sunI = smooth(-1.2, 5, e) * (0.6 + 0.5 * smooth(0, 30, e)) * Math.max(0.04, veil);
  // Under cloud by day the light is broad and pale, and it is still light: without it every World is one grey.
  const broad = 0.42 * smooth(2, 14, e) * smooth(0.3, 0.9, Math.max(cloud, fog));
  const sunColor = keys(SUN, e).map((v) => v * sunI);
  const moonUp = smooth(-2, 6, s.moonAlt ?? -90) * (s.moonFrac ?? 0);
  const moonI = 0.17 * moonUp * smooth(3, -8, e) * Math.max(0.06, veil);
  const moonColor = [0.46, 0.6, 1.0].map((v) => v * moonI);

  // the sky: clear colours by the sun's height, a little moonlight in them, then greyed by cloud and fog
  let zen = keys(ZENITH, e), hor = keys(HORIZON, e), glow = keys(GLOW, e);
  const moonSky = 0.012 * moonUp * night;
  zen = zen.map((v, i) => v + [0.25, 0.38, 0.8][i] * moonSky);
  hor = hor.map((v, i) => v + [0.4, 0.5, 0.8][i] * moonSky);
  const grey = (c, k, lift) => { const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map((v, i) => v + (l * [0.88, 0.98, 1.12][i] * lift - v) * k); };
  const over = Math.max(cloud * 0.62, fog * 0.8);
  zen = grey(zen, over, 1.25 - 0.55 * cloud); hor = grey(hor, over * 0.9, 1.0 - 0.3 * cloud);
  glow = glow.map((v) => v * 0.55 * (1 - 0.8 * Math.max(cloud, fog)));

  // light from the dome, with a floor of starlight so a moonless night still reads
  const ambient = zen.map((v, i) => 0.62 * (0.55 * v + 0.45 * hor[i]) + [0.006, 0.009, 0.018][i]);

  // A host whose sky is a drawing on its own scale (the desktop keeps the Sun and the Moon in the
  // frame however high they stand) says where it draws them, sunY and moonY; the light then comes
  // from exactly there through the standard camera, so a shadow, a glint or a halo agrees with the
  // disc that is seen. Colour and strength still follow the true altitude.
  const through = (x, y) => {
    const v = [(x - 0.5) * 2 * aspect * fov, (y - horizon) * 2 * fov, 1], l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const sunDir = s.sunY != null ? through(sunX, s.sunY) : dirAt(sunX, e);
  const moonDir = s.moonY != null ? through(moonX, s.moonY) : dirAt(moonX, s.moonAlt ?? -30);
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const ws = lum(sunColor) ** 2, wm = lum(moonColor) ** 2, w = ws / (ws + wm + 1e-9);
  let key = sunDir.map((v, i) => v * w + moonDir[i] * (1 - w));
  key[1] = Math.max(key[1], 0.03);
  const kl = Math.hypot(...key) || 1; key = besideUs(key.map((v) => v / kl), sunX, e);

  const wind = Array.isArray(s.wind) ? s.wind : [(s.wind ?? 0.1) * 0.92, (s.wind ?? 0.1) * 0.38];
  return {
    uHorizon: horizon, uFov: fov, uAspect: aspect, uSeed: s.seed ?? 0,
    uSunDir: sunDir, uMoonDir: moonDir, uKeyDir: key,
    uSunColor: sunColor, uMoonColor: moonColor, uKeyColor: sunColor.map((v, i) => v * (1 + 0.4 * smooth(4, 13, e)) + moonColor[i] + [1, 0.86, 0.66][i] * broad),
    uAmbient: ambient, uSkyZenith: zen, uSkyHorizon: hor, uSunGlow: glow,
    uSunElev: e, uNight: night, uMoonPhase: s.moonPhase ?? 0.5, uMoonIllum: s.moonFrac ?? 1,
    uCloud: cloud, uRain: s.rain ?? 0, uSnow: s.snow ?? 0, uFog: fog, uWind: wind,
    uWet: s.wet ?? clamp((s.rain ?? 0) * 1.6), uSnowCover: s.snowCover ?? clamp((s.snow ?? 0) * 1.2),
    uCelestial: celestial(s.lat ?? 47.38, s.lst ?? 0),
  };
}

// Equatorial (x to the vernal equinox, z to the pole) to view space for a camera facing south
// (north of the equator; the engine mirrors nothing, so a southern host passes its own matrix).
// To the right of somebody who faces south is the west: a greater right ascension stands further left. (Until
// 2026-12-25 it was the other way round, and every figure stood back to front.) Column-major 4x4.
function celestial(lat, lst) {
  const la = lat * D2R, t = lst * D2R, col = (v) => {
    const x = v[0] * Math.cos(t) + v[1] * Math.sin(t), y = -v[0] * Math.sin(t) + v[1] * Math.cos(t), z = v[2]; // rotate by -lst: x to the meridian
    const east = y, up = Math.sin(la) * z + Math.cos(la) * x, north = Math.cos(la) * z - Math.sin(la) * x;
    return [-east, up, -north];
  };
  const a = col([1, 0, 0]), b = col([0, 1, 0]), c = col([0, 0, 1]);
  return [a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, 0, 0, 0, 1];
}

// The site's sky tells its light with a "sky:state" event; this turns its detail into a state.
// frame: { width, height } in the same CSS pixels the event's moonAt uses.
function fromSiteSky(d, { width, height, horizon = 0.34, fov = 0.42 } = {}) {
  const wx = WEATHER[d.weather] || WEATHER.clear;
  const s = Object.assign({ sunAlt: d.sunAlt, sunX: d.sunX, sunY: null, moonFrac: d.moonFrac ?? 0, moonPhase: d.moonPhase ?? 0.5, moonAlt: -30, moonX: null, moonY: null, wet: null, snowCover: null, }, wx, { });
  if (d.moonAt && width && height) {
    s.moonX = d.moonAt.x / width;
    s.moonAlt = Math.atan(((1 - d.moonAt.y / height) - horizon) * 2 * fov) * R2D; // through the standard camera
  }
  return s;
}
