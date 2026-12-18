// The hero sky: the real sky above the visitor, now, as the desktop draws it.
// The place is guessed from the time zone (astro.js) and never leaves this page.
// Sun, moon, stars, constellation figures and the Milky Way are computed here; nothing is fetched.

// Bright stars and figures (J2000 RA/Dec, degrees). Lines index into each figure's star list.
const FIGURES = [
  { n: "Orion", s: [[88.79, 7.41, 0.5], [78.63, -8.2, 0.1], [81.28, 6.35, 1.6], [83.0, -0.3, 2.2], [84.05, -1.2, 1.7], [85.19, -1.94, 1.8], [86.94, -9.67, 2.1], [83.78, 9.93, 3.4]], l: [[7, 0], [7, 2], [0, 5], [2, 3], [3, 4], [4, 5], [5, 6], [3, 1]] },
  { n: "Taurus", s: [[68.98, 16.51, 0.9], [81.57, 28.61, 1.7], [84.41, 21.14, 3.0], [67.17, 15.87, 3.4], [64.95, 15.63, 3.6], [65.73, 17.54, 3.8], [67.15, 19.18, 3.5]], l: [[2, 0], [0, 3], [3, 4], [4, 5], [5, 6], [6, 1]] },
  { n: "Pleiades", s: [[56.87, 24.11, 2.9], [57.29, 24.05, 3.6], [56.22, 24.11, 3.7], [56.46, 24.37, 3.9], [56.58, 23.95, 4.2], [56.3, 24.47, 4.3], [57.3, 24.14, 5.1]], l: [] },
  { n: "Gemini", s: [[113.65, 31.89, 1.6], [116.33, 28.03, 1.1], [99.43, 16.4, 1.9], [100.98, 25.13, 3.0], [95.74, 22.51, 2.9], [110.03, 21.98, 3.5]], l: [[0, 1], [0, 3], [3, 4], [1, 5], [5, 2]] },
  { n: "Canis Major", s: [[101.29, -16.72, -1.5], [95.67, -17.96, 2.0], [104.66, -28.97, 1.5], [107.1, -26.39, 1.8], [111.02, -29.3, 2.4]], l: [[1, 0], [0, 3], [3, 4], [3, 2]] },
  { n: "Canis Minor", s: [[114.83, 5.22, 0.4], [111.79, 8.29, 2.9]], l: [[0, 1]] },
  { n: "Auriga", s: [[79.17, 46.0, 0.1], [89.88, 44.95, 1.9], [89.93, 37.21, 2.6], [74.25, 33.17, 2.7], [75.49, 43.82, 3.0]], l: [[0, 1], [1, 2], [3, 4], [4, 0]] },
  { n: "Perseus", s: [[51.08, 49.86, 1.8], [47.04, 40.96, 2.1], [55.73, 47.79, 3.0], [46.2, 53.51, 2.9], [59.46, 40.01, 2.9], [58.53, 31.88, 2.9]], l: [[3, 0], [0, 2], [2, 4], [4, 5], [0, 1]] },
  { n: "Cassiopeia", s: [[2.29, 59.15, 2.3], [10.13, 56.54, 2.2], [14.18, 60.72, 2.5], [21.45, 60.24, 2.7], [28.6, 63.67, 3.4]], l: [[0, 1], [1, 2], [2, 3], [3, 4]] },
  { n: "Ursa Major", s: [[165.93, 61.75, 1.8], [165.46, 56.38, 2.4], [178.46, 53.69, 2.4], [183.86, 57.03, 3.3], [193.51, 55.96, 1.8], [200.98, 54.93, 2.2], [206.89, 49.31, 1.9]], l: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]] },
  { n: "Ursa Minor", s: [[37.95, 89.26, 2.0], [263.05, 86.59, 4.4], [251.49, 82.04, 4.2], [236.01, 77.79, 4.3], [222.68, 74.16, 2.1], [230.18, 71.83, 3.0], [244.38, 75.76, 4.9]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
  { n: "Leo", s: [[152.09, 11.97, 1.4], [151.83, 16.76, 3.5], [154.99, 19.84, 2.0], [154.17, 23.42, 3.4], [148.19, 26.01, 3.9], [146.46, 23.77, 3.0], [168.53, 20.52, 2.6], [177.26, 14.57, 2.1], [168.56, 15.43, 3.3]], l: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 7], [7, 8], [8, 0]] },
  { n: "Boötes", s: [[213.92, 19.18, -0.1], [221.25, 27.07, 2.4], [208.67, 18.4, 2.7], [218.02, 38.31, 3.0], [225.49, 40.39, 3.5], [228.88, 33.31, 3.5]], l: [[0, 1], [1, 5], [5, 4], [4, 3], [3, 0], [0, 2]] },
  { n: "Virgo", s: [[201.3, -11.16, 1.0]], l: [] },
  { n: "Hercules", s: [[258.76, 36.81, 3.2], [250.32, 38.92, 3.5], [250.32, 31.6, 2.8], [255.07, 30.93, 3.9]], l: [[3, 2], [2, 1], [1, 0], [0, 3]] },
  { n: "Lyra", s: [[279.23, 38.78, 0.0], [281.08, 39.67, 4.6], [281.19, 37.61, 4.4], [283.63, 36.9, 4.3], [284.74, 32.69, 3.3], [282.52, 33.36, 3.5]], l: [[0, 1], [0, 2], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2]] },
  { n: "Cygnus", s: [[310.36, 45.28, 1.3], [305.56, 40.26, 2.2], [311.55, 33.97, 2.5], [296.24, 45.13, 2.9], [292.68, 27.96, 3.1], [299.08, 35.08, 3.9], [318.23, 30.23, 3.2], [292.43, 51.73, 3.8]], l: [[0, 1], [1, 5], [5, 4], [3, 1], [1, 2], [2, 6], [3, 7]] },
  { n: "Aquila", s: [[297.7, 8.87, 0.8], [296.57, 10.61, 2.7], [298.83, 6.41, 3.7], [291.38, 3.12, 3.4], [286.56, -4.88, 3.4], [286.35, 13.86, 3.0], [302.83, -0.82, 3.2]], l: [[5, 1], [1, 0], [0, 2], [0, 3], [3, 4], [2, 6]] },
  { n: "Scorpius", s: [[247.35, -26.43, 1.0], [240.08, -22.62, 2.3], [241.36, -19.81, 2.6], [239.71, -26.11, 2.9], [245.3, -25.59, 2.9], [248.97, -28.22, 2.8], [252.54, -34.29, 2.3], [252.97, -38.05, 3.0], [254.66, -42.36, 3.6], [258.04, -43.24, 3.3], [264.33, -43.0, 1.9], [266.9, -40.13, 3.0], [265.62, -39.03, 2.4], [263.4, -37.1, 1.6]], l: [[2, 1], [1, 3], [1, 4], [4, 0], [0, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]] },
  { n: "Sagittarius", s: [[276.04, -34.38, 1.8], [275.25, -29.83, 2.7], [276.99, -25.42, 2.8], [283.82, -26.3, 2.0], [285.65, -29.88, 2.6], [281.41, -26.99, 3.2], [286.74, -27.67, 3.3], [271.45, -30.42, 3.0]], l: [[7, 0], [0, 1], [1, 7], [1, 2], [2, 5], [5, 1], [5, 3], [3, 6], [6, 4], [4, 5], [4, 0]] },
  { n: "Pegasus", s: [[346.19, 15.21, 2.5], [345.94, 28.08, 2.4], [3.31, 15.18, 2.8], [2.1, 29.09, 2.1], [326.05, 9.88, 2.4], [332.55, 6.2, 3.5]], l: [[0, 1], [1, 3], [3, 2], [2, 0], [0, 5], [5, 4]] },
  { n: "Andromeda", s: [[2.1, 29.09, 2.1], [9.83, 30.86, 3.3], [17.43, 35.62, 2.1], [30.97, 42.33, 2.1]], l: [[0, 1], [1, 2], [2, 3]] },
  { n: "Crux", s: [[186.65, -63.1, 0.8], [191.93, -59.69, 1.3], [187.79, -57.11, 1.6], [183.79, -58.75, 2.8]], l: [[0, 2], [1, 3]] },
  { n: "Centaurus", s: [[219.9, -60.83, -0.3], [210.96, -60.37, 0.6]], l: [[0, 1]] },
  { n: "Carina", s: [[95.99, -52.7, -0.7]], l: [] },
  { n: "Eridanus", s: [[24.43, -57.24, 0.5]], l: [] },
  { n: "Piscis Austrinus", s: [[344.41, -29.62, 1.2]], l: [] },
];

// equatorial (J2000) → galactic
const EG = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.44482963, 0.7469822445], [-0.867666149, -0.1980763734, 0.4559837762]];
const mul = (M, v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
const mulT = (M, v) => [M[0][0] * v[0] + M[1][0] * v[1] + M[2][0] * v[2], M[0][1] * v[0] + M[1][1] * v[1] + M[2][1] * v[2], M[0][2] * v[0] + M[1][2] * v[1] + M[2][2] * v[2]];

(function sky() {
  const hero = $(".hero"), farLayer = $("#sky-far-layer"), nearLayer = $("#sky-near-layer");
  const far = $("#sky-far"), near = $("#sky-near"), moonBox = $("#moon"), moonCv = $("#moon canvas"), nameEl = $("#sky-name");
  const hudMoon = $("#hud-moon"), hudSky = $("#hud-sky"), tonightBtn = $("#sky-mode");
  if (!far || !near) return;
  const fctx = far.getContext("2d", { alpha: false }), nctx = near.getContext("2d");
  const place = guessPlace();
  const given = siteMoment(); // ?at=<ISO time> freezes the sky at that moment, as the theme does
  const fixedTime = given.fixed ? given.date : null;
  let mode = "live";

  // ---- deterministic noise (so the same sky looks the same on every visit)
  function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const PERM = new Uint8Array(512); { const r = mulberry32(1993); const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
  const fade = (t) => t * t * (3 - 2 * t);
  function vnoise(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = fade(x - X), fy = fade(y - Y), fz = fade(z - Z);
    const h = (i, j, k) => PERM[(PERM[(PERM[(X + i) & 255] + Y + j) & 255] + Z + k) & 255] / 255;
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
  }
  function fbm(x, y, z, o) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f, z * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }

  // ---- background stars, fixed to the sky: uniform, plus concentrated in the galactic plane
  const field = [];
  {
    const r = mulberry32(2009);
    const gauss = () => (r() + r() + r() + r() - 2) * 0.866;
    for (let i = 0; i < 22000; i++) {
      let v;
      if (i < 6000) { const z = r() * 2 - 1, t = r() * TAU, s = Math.sqrt(1 - z * z); v = [s * Math.cos(t), s * Math.sin(t), z]; }
      else { // galactic: brighter towards the centre
        let l; do { l = (r() * 2 - 1) * Math.PI; } while (r() > 0.35 + 0.65 * Math.exp(-((l / 1.1) ** 2)));
        const b = gauss() * (0.06 + 0.06 * Math.exp(-((l / 0.6) ** 2)));
        v = mulT(EG, [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]);
      }
      const m = r(), inBand = i >= 6000;
      field.push({ v, a: inBand ? 0.05 + 0.4 * m ** 3 : 0.1 + 0.75 * m ** 4, s: m > 0.985 ? 1.25 : m > 0.9 ? 0.85 : 0.55, warm: r() < 0.12 ? 1 : r() < 0.2 ? -1 : 0 });
    }
  }
  const catalog = FIGURES.map((f) => ({ ...f, v: f.s.map(([ra, dec, mag]) => ({ v: eqVec(ra, dec), mag })) }));

  // ---- state for one moment
  let W = 0, H = 0, dpr = 1, cam = null, S = null;
  function moment() {
    const date = fixedTime || (mode === "tonight" ? tonight() : new Date());
    const J = jd(date), lst = norm360(gmst(J) + place.lon), lat = place.lat * D2R;
    const sun = sunRaDec(J), moon = moonRaDec(J);
    return { date, J, lst, lat, sun, moon };
  }
  function tonight() { // the next moment the sky is fully dark: 22:00 local, or now if already night
    const d = new Date(); const t = new Date(d); t.setHours(22, 0, 0, 0); if (d.getHours() >= 22 || d.getHours() < 4) return d; return t;
  }
  // equatorial unit vector → local horizontal (east, north, up)
  function toHor(v, m) {
    const lstR = m.lst * D2R, c = Math.cos(lstR), s = Math.sin(lstR);
    // hour-angle frame: x towards the meridian, y towards the west
    const xh = v[0] * c + v[1] * s, yh = v[0] * s - v[1] * c, z = v[2];
    const sl = Math.sin(m.lat), cl = Math.cos(m.lat);
    return [-yh, -xh * sl + z * cl, xh * cl + z * sl]; // east, north, up
  }
  function horToEq(e, n, u, m) {
    const sl = Math.sin(m.lat), cl = Math.cos(m.lat);
    const xh = -n * sl + u * cl, z = n * cl + u * sl, yh = -e;
    const lstR = m.lst * D2R, c = Math.cos(lstR), s = Math.sin(lstR);
    return [xh * c + yh * s, xh * s - yh * c, z];
  }
  function camera(az, alt) {
    const f = [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
    let r = [f[1], -f[0], 0]; const rl = Math.hypot(r[0], r[1]); r = [r[0] / rl, r[1] / rl, 0];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    return { f, r, u };
  }
  function project(h, c) { // stereographic, from the camera
    const px = h[0] * c.r[0] + h[1] * c.r[1] + h[2] * c.r[2], py = h[0] * c.u[0] + h[1] * c.u[1] + h[2] * c.u[2], pz = h[0] * c.f[0] + h[1] * c.f[1] + h[2] * c.f[2];
    if (pz < -0.2) return null;
    const k = 2 / (1 + pz);
    return { x: c.cx + c.k * px * k, y: c.cy - c.k * py * k };
  }

  // Choose where to look: the richest stretch of Milky Way above the horizon, kept clear of the words.
  function chooseView(m) {
    const pts = [];
    for (let l = -180; l < 180; l += 5) {
      const L = l * D2R, w = 0.3 + Math.exp(-((L / 1.1) ** 2)) + 0.3 * Math.exp(-(((L - 1.4) / 0.4) ** 2));
      pts.push({ h: toHor(mulT(EG, [Math.cos(L), Math.sin(L), 0]), m), w });
    }
    const moonH = toHor(eqVec(m.moon.ra, m.moon.dec), m);
    let best = null;
    for (let a = 0; a < 360; a += 10) {
      const c = { ...camera(a * D2R, cam.alt), cx: cam.cx, cy: cam.cy, k: cam.k };
      let score = 0;
      for (const p of pts) {
        if (p.h[2] < 0.12) continue;
        const q = project(p.h, c);
        if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
        const clear = q.x > W * 0.5 || q.y < H * 0.3 ? 1 : 0.45; // the words live lower left
        score += p.w * clear * Math.min(1, p.h[2] * 3);
      }
      if (moonH[2] > 0.08) { const q = project(moonH, c); if (q && q.x > W * 0.55 && q.x < W - 40 - Math.max(90, W * 0.07) && q.y > 40 + H * 0.1 && q.y < H * 0.5) score += 4; else if (q && q.x > 0 && q.x < W * 0.62 && q.y > H * 0.15 && q.y < H) score -= 50; }
      if (!best || score > best.score) best = { score, az: a * D2R };
    }
    return best.az;
  }

  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 1.75);
    W = far.clientWidth; H = far.clientHeight;
    for (const cv of [far, near]) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const portrait = H > W;
    cam = { alt: (portrait ? 42 : 34) * D2R, cx: W * 0.5, cy: H * (portrait ? 0.5 : 0.56), k: Math.max(W, H) * (portrait ? 0.62 : 0.5) };
    render();
  }

  function render() {
    S = moment();
    const az = chooseView(S);
    Object.assign(cam, camera(az, cam.alt));
    const sunH = toHor(eqVec(S.sun.ra, S.sun.dec), S), sunAlt = Math.asin(sunH[2]) * R2D;
    S.sunAlt = sunAlt; S.sunH = sunH;
    S.dark = Math.min(1, Math.max(0, (-sunAlt - 2) / 14)); // 0 by day, 1 in full night
    S.dayDim = 0.22 + 0.78 * S.dark; // by day the stars stay faintly visible, as a dream detail
    const t0 = performance.now();
    paintFar();
    placeStars();
    paintMoon();
    hero.dataset.skyMs = String(Math.round(performance.now() - t0)); // the cost of one full sky, readable in the DOM
    hud();
  }

  // ---------------------------------------------------------------- the far layer: ground light, Milky Way, star dust
  function paintFar() {
    const c = fctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // sky colour by the real sun: night ink → blue hour → a deep, quiet day
    const d = S.dark;
    const topC = mix([14, 26, 46], [5, 6, 10], d), lowC = mix([40, 62, 92], [9, 12, 20], d);
    const g = c.createLinearGradient(0, 0, 0, far.height);
    g.addColorStop(0, rgb(topC)); g.addColorStop(0.75, rgb(lowC)); g.addColorStop(1, rgb(mix(lowC, [4, 4, 5], 0.4)));
    c.fillStyle = g; c.fillRect(0, 0, far.width, far.height);
    // twilight glow where the sun is, when it is near the horizon
    const tw = Math.max(0, 1 - Math.abs(S.sunAlt + 6) / 12);
    if (tw > 0) {
      const sh = [S.sunH[0], S.sunH[1], Math.max(0.02, S.sunH[2])];
      const q = project(sh, cam) || { x: W * 0.8, y: H };
      const gx = Math.max(-W * 0.2, Math.min(W * 1.2, q.x)) * dpr, gy = H * dpr * 1.02;
      const rg = c.createRadialGradient(gx, gy, 0, gx, gy, W * dpr * 0.75);
      rg.addColorStop(0, `rgba(247,147,26,${0.16 * tw})`); rg.addColorStop(0.35, `rgba(150,80,60,${0.08 * tw})`); rg.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = rg; c.fillRect(0, 0, far.width, far.height);
    }
    // Milky Way: computed on a coarse grid from galactic latitude, brightness by longitude, dust by noise
    const cell = 3, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    const img = new ImageData(gw, gh), px = img.data;
    const vis = (0.15 + 0.85 * d);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const X = (i * cell - cam.cx) / cam.k, Y = -(j * cell - cam.cy) / cam.k, r2 = X * X + Y * Y, den = 4 + r2;
        const qx = (4 * X) / den, qy = (4 * Y) / den, qz = (4 - r2) / den;
        const e = qx * cam.r[0] + qy * cam.u[0] + qz * cam.f[0], n = qx * cam.r[1] + qy * cam.u[1] + qz * cam.f[1], u = qx * cam.r[2] + qy * cam.u[2] + qz * cam.f[2];
        if (u < -0.02) continue;
        const eq = horToEq(e, n, u, S), gv = mul(EG, eq);
        const b = Math.asin(Math.max(-1, Math.min(1, gv[2]))), l = Math.atan2(gv[1], gv[0]);
        const core = Math.exp(-((l / 0.75) ** 2)), cyg = Math.exp(-(((l - 1.38) / 0.35) ** 2));
        const bright = 0.28 + 0.9 * core + 0.3 * cyg;
        const sig = 0.075 + 0.1 * core;
        const band = Math.exp(-((b / sig) ** 2)), halo = Math.exp(-((b / (sig * 3.2)) ** 2));
        if (halo < 0.004) continue;
        const nz = fbm(eq[0] * 7 + 7, eq[1] * 7, eq[2] * 7, 5);
        const fine = band > 0.05 ? fbm(eq[0] * 34, eq[1] * 34 + 3, eq[2] * 34, 3) : 0.5;
        let I = bright * (band * (0.18 + 2.1 * nz ** 2.4) * (0.55 + 0.9 * fine ** 1.5) + halo * 0.1);
        // dark lanes: the rift from Cygnus to Sagittarius, broken by dust
        const riftOn = Math.exp(-(((l - 0.55) / 0.75) ** 2));
        const rift = riftOn * Math.exp(-(((b - 0.018) / (0.022 + 0.02 * nz)) ** 2)) * (0.4 + 0.9 * fbm(eq[0] * 9, eq[1] * 9, eq[2] * 9 + 5, 4));
        I *= 1 - Math.min(0.85, rift);
        I *= Math.min(1, Math.max(0, u * 9)) * vis; // extinction near the horizon; daylight washes it out
        const warm = core * 0.85;
        const k = (j * gw + i) * 4;
        px[k] = 150 + 105 * warm * 0.9 + 40 * (1 - warm); px[k + 1] = 160 + 55 * warm + 30 * (1 - warm); px[k + 2] = 205 - 40 * warm; px[k + 3] = Math.min(255, I * 150);
      }
    }
    const tmp = document.createElement("canvas"); tmp.width = gw; tmp.height = gh; tmp.getContext("2d").putImageData(img, 0, 0);
    c.save(); c.globalCompositeOperation = "lighter"; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
    c.drawImage(tmp, 0, 0, gw * cell * dpr, gh * cell * dpr);
    c.globalAlpha = 0.35; c.filter = "blur(4px)"; c.drawImage(tmp, 0, 0, gw * cell * dpr, gh * cell * dpr); c.filter = "none"; // the glow
    c.restore();
    // star dust, fixed to the sky
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dim = S.dayDim;
    for (const s of field) {
      const h = toHor(s.v, S); if (h[2] < 0) continue;
      const q = project(h, cam); if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
      const a = s.a * dim * Math.min(1, h[2] * 6);
      if (a < 0.02) continue;
      c.fillStyle = s.warm > 0 ? `rgba(255,221,186,${a})` : s.warm < 0 ? `rgba(196,214,255,${a})` : `rgba(236,240,255,${a})`;
      if (s.s > 1) { c.beginPath(); c.arc(q.x, q.y, 0.95, 0, TAU); c.fill(); }
      else c.fillRect(q.x, q.y, s.s, s.s);
    }
  }
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

  // ---------------------------------------------------------------- near layer: real figures and bright stars, alive
  let figs = [], twinklers = [];
  function placeStars() {
    figs = [];
    for (const f of catalog) {
      const pts = f.v.map(({ v, mag }) => { const h = toHor(v, S); if (h[2] < 0.01) return null; const q = project(h, cam); return q && { ...q, mag, alt: h[2] }; });
      const on = pts.filter((p) => p && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40);
      if (!on.length) continue;
      const cx = on.reduce((a, p) => a + p.x, 0) / on.length, cy = on.reduce((a, p) => a + p.y, 0) / on.length;
      figs.push({ n: f.n, pts, l: f.l, cx, cy });
    }
    const r = mulberry32(42);
    twinklers = figs.flatMap((f) => f.pts.filter(Boolean)).map((p) => ({ ...p, ph: r() * TAU, sp: 0.6 + r() * 1.4 }));
  }
  const born = performance.now();
  let mol = null, nextMol = 9;
  // A molecule, now and then, in the bitbaum manner: bonds that stop short of their atoms,
  // double bonds as two hairlines, heteroatoms as small stars. Very faint, slow, and never named.
  const molNames = Object.keys(MOLECULES);
  let lastMol = -1;
  function spawnMolecule(t) {
    let k; do { k = Math.floor(Math.random() * molNames.length); } while (k === lastMol && molNames.length > 1);
    lastMol = k;
    const m = MOLECULES[molNames[k]], atoms = Object.entries(m.atoms);
    const bond = Math.max(11, Math.min(24, Math.min(W, H) * 0.024));
    const mx = atoms.reduce((a, [, p]) => a + p[0], 0) / atoms.length, my = atoms.reduce((a, [, p]) => a + p[1], 0) / atoms.length;
    const ext = Math.max(...atoms.map(([, p]) => Math.hypot(p[0] - mx, p[1] - my))) * bond + 14;
    // drawn once into its own small canvas; each frame only stamps it, with the fade
    const cv = document.createElement("canvas"), side = Math.ceil(ext * 2);
    cv.width = cv.height = Math.ceil(side * dpr);
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rot = (Math.random() - 0.5) * Math.PI, cr = Math.cos(rot), sr = Math.sin(rot), P = {};
    for (const [id, [x, y]] of atoms) { const dx = (x - mx) * bond, dy = -(y - my) * bond; P[id] = [side / 2 + dx * cr - dy * sr, side / 2 + dx * sr + dy * cr]; }
    g.lineCap = "round"; g.lineWidth = 0.75; g.strokeStyle = "rgba(208,216,240,0.55)";
    for (const [a, b, order] of m.bonds) {
      const [x1, y1] = P[a], [x2, y2] = P[b], d = Math.hypot(x2 - x1, y2 - y1) || 1, k2 = 3.8 / d;
      const nx = (-(y2 - y1) / d) * 1.7, ny = ((x2 - x1) / d) * 1.7;
      for (const o of order === 2 ? [1, -1] : [0]) {
        g.beginPath(); g.moveTo(x1 + (x2 - x1) * k2 + nx * o, y1 + (y2 - y1) * k2 + ny * o); g.lineTo(x2 - (x2 - x1) * k2 + nx * o, y2 - (y2 - y1) * k2 + ny * o); g.stroke();
      }
    }
    for (const [id, [px, py]] of Object.entries(P)) {
      const el = atomOf(id), hetero = el !== "C", rgb = el === "N" ? "247,147,26" : "244,244,250";
      const r = hetero ? 1.5 : 1, gl = g.createRadialGradient(px, py, 0, px, py, r * 6);
      gl.addColorStop(0, `rgba(${rgb},${hetero ? 0.4 : 0.22})`); gl.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gl; g.fillRect(px - r * 6, py - r * 6, r * 12, r * 12);
      if (hetero) { g.strokeStyle = `rgba(${rgb},0.3)`; g.lineWidth = 0.5; g.beginPath(); g.moveTo(px - 6, py); g.lineTo(px + 6, py); g.moveTo(px, py - 6); g.lineTo(px, py + 6); g.stroke(); }
      g.fillStyle = `rgba(${rgb},0.85)`; g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
    }
    // a quiet place: upper right on wide screens, high and central on phones, away from the words
    const x = W > 900 ? W * (0.7 + Math.random() * 0.2) : W * (0.3 + Math.random() * 0.4);
    const y = W > 900 ? H * (0.12 + Math.random() * 0.22) : H * (0.1 + Math.random() * 0.1);
    mol = { cv, side, x, y, born: t, life: 34, drift: (Math.random() - 0.5) * 0.25 };
  }
  function drawNear(t) {
    const c = nctx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, near.width, near.height); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const draw = reduceMotion ? 1 : Math.min(1, Math.max(0, ((performance.now() - born) / 1000 - 0.8) / 4.5)); // figures draw themselves in once
    const dim = S.dayDim;
    c.lineWidth = 0.7; c.strokeStyle = `rgba(214,222,245,${0.15 * dim})`;
    c.beginPath();
    for (const f of figs) {
      const nl = Math.ceil(f.l.length * draw);
      for (let i = 0; i < nl; i++) { const a = f.pts[f.l[i][0]], b = f.pts[f.l[i][1]]; if (!a || !b) continue; c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
    }
    c.stroke();
    for (const s of twinklers) {
      const base = Math.max(0.2, Math.min(1, (3.6 - s.mag) / 3.6)) * dim * Math.min(1, s.alt * 5);
      const a = base * (reduceMotion ? 0.9 : 0.78 + 0.22 * Math.sin(t * s.sp + s.ph));
      const rad = 0.7 + Math.max(0, 2.4 - s.mag) * 0.55;
      if (s.mag < 1.5) { const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad * 6); g.addColorStop(0, `rgba(230,236,255,${0.22 * a})`); g.addColorStop(1, "rgba(230,236,255,0)"); c.fillStyle = g; c.fillRect(s.x - rad * 6, s.y - rad * 6, rad * 12, rad * 12); }
      c.fillStyle = `rgba(242,245,255,${a})`; c.beginPath(); c.arc(s.x, s.y, rad, 0, TAU); c.fill();
    }
    if (mol) {
      const age = t - mol.born;
      if (age > mol.life) { mol = null; nextMol = t + 26 + Math.random() * 30; }
      else {
        const fd = Math.max(0, Math.min(1, age / 9, (mol.life - age) / 9));
        c.globalAlpha = 0.34 * fd * fd * (0.35 + 0.65 * S.dark);
        c.drawImage(mol.cv, mol.x - mol.side / 2 + age * mol.drift, mol.y - mol.side / 2, mol.side, mol.side);
        c.globalAlpha = 1;
      }
    }
  }

  // ---------------------------------------------------------------- the moon, painted per pixel: maria, rays, terminator, earthshine
  const MARIA = [[-0.33, 0.43, 0.27, 1], [0.2, 0.45, 0.16, 1], [0.33, 0.13, 0.2, 0.9], [0.68, 0.33, 0.11, 1], [0.55, -0.12, 0.14, 0.8], [0.33, -0.27, 0.09, 0.8], [-0.2, -0.35, 0.16, 0.7], [-0.6, 0.08, 0.33, 0.75], [-0.45, -0.37, 0.09, 0.8], [0.02, 0.72, 0.1, 0.55], [-0.25, 0.72, 0.08, 0.5], [0.06, 0.24, 0.07, 0.7]];
  function paintMoon() {
    const mh = toHor(eqVec(S.moon.ra, S.moon.dec), S);
    const q = mh[2] > 0.03 ? project(mh, cam) : null;
    const elong = Math.acos(Math.max(-1, Math.min(1, eqVec(S.moon.ra, S.moon.dec).reduce((a, x, i) => a + x * eqVec(S.sun.ra, S.sun.dec)[i], 0))));
    const frac = (1 - Math.cos(elong)) / 2;
    const waxing = norm360(S.moon.ra - S.sun.ra) < 180;
    S.moonInfo = { frac, waxing, up: mh[2] > 0, inView: !!(q && q.x > 40 && q.x < W - 40 && q.y > 40 && q.y < H * 0.85) };
    if (!S.moonInfo.inView) { moonBox.style.display = "none"; return; }
    moonBox.style.display = "";
    // direction of the sun on screen, from the moon
    const sv = eqVec(S.sun.ra, S.sun.dec), mv = eqVec(S.moon.ra, S.moon.dec);
    const tv = mv.map((x, i) => x + (sv[i] - x * Math.cos(elong)) * 0.02); const qt = project(toHor(tv, S), cam);
    let dx = qt ? qt.x - q.x : 1, dy = qt ? qt.y - q.y : 0; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const D = Math.round(Math.max(44, Math.min(96, Math.min(W, H) * 0.075))), box = D * 4;
    moonBox.style.width = moonBox.style.height = `${box}px`;
    moonBox.style.left = `${q.x - box / 2 - 40}px`; moonBox.style.top = `${q.y - box / 2 - 40}px`; // the sky layers bleed 40px past the hero
    const P = Math.round(box * dpr); moonCv.width = moonCv.height = P;
    const c = moonCv.getContext("2d"), R = (D / 2) * dpr, C0 = P / 2;
    // halo, by how much is lit
    const hg = c.createRadialGradient(C0, C0, R * 0.9, C0, C0, P / 2);
    hg.addColorStop(0, `rgba(215,222,240,${0.16 * frac * S.dayDim + 0.02})`); hg.addColorStop(0.35, `rgba(190,200,230,${0.05 * frac})`); hg.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = hg; c.fillRect(0, 0, P, P);
    const sz = Math.ceil(R * 2) + 2, img = c.createImageData(sz, sz), px = img.data, x0 = C0 - sz / 2;
    const Lx = Math.sin(elong) * dx, Ly = -Math.sin(elong) * dy, Lz = -Math.cos(elong);
    const tilt = -0.35, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) {
      const u = (i + 0.5 - sz / 2) / R, v = -(j + 0.5 - sz / 2) / R, r2 = u * u + v * v;
      if (r2 > 1.0) continue;
      const nz = Math.sqrt(1 - r2);
      const mu = u * ct - v * st, mv2 = u * st + v * ct; // the face, tilted
      let alb = 0.92;
      for (const [cx, cy, rr, k] of MARIA) { const dd = Math.hypot(mu - cx, mv2 - cy) / rr; if (dd < 1.6) alb -= 0.3 * k * Math.max(0, 1 - dd * dd * 0.55) * (0.75 + 0.5 * vnoise(mu * 9 + 3, mv2 * 9, 1)); }
      alb += (fbm(mu * 7, mv2 * 7, 2, 4) - 0.5) * 0.16;
      const ty = Math.hypot(mu + 0.12, mv2 + 0.66); alb += Math.max(0, 1 - ty / 0.05) * 0.25 + Math.max(0, 1 - ty / 0.5) * 0.05 * vnoise(Math.atan2(mv2 + 0.66, mu + 0.12) * 6, 1, 1); // Tycho and a hint of its rays
      const cp = Math.hypot(mu + 0.27, mv2 - 0.2); alb += Math.max(0, 1 - cp / 0.045) * 0.16;
      alb = Math.max(0.35, Math.min(1.05, alb));
      const ndl = u * Lx + v * Ly + nz * Lz;
      const lit = Math.max(0, Math.min(1, (ndl + 0.05) / 0.1));
      const shade = lit * (0.62 + 0.38 * Math.sqrt(Math.max(0, ndl)));
      const earth = 0.06 * (1 - lit) * (1 - frac) ** 2; // earthshine: strong at a thin crescent, gone near full
      const edge = Math.min(1, (1 - Math.sqrt(r2)) * R * 1.2);
      const k = (j * sz + i) * 4;
      px[k] = Math.min(255, alb * (255 * shade + 120 * earth)); px[k + 1] = Math.min(255, alb * (248 * shade + 138 * earth)); px[k + 2] = Math.min(255, alb * (234 * shade + 168 * earth));
      px[k + 3] = 255 * edge * Math.min(1, shade + earth * 9) ;
    }
    const tmp = document.createElement("canvas"); tmp.width = tmp.height = sz; tmp.getContext("2d").putImageData(img, 0, 0);
    c.drawImage(tmp, x0, x0);
  }

  // ---------------------------------------------------------------- what the corner says
  function hud() {
    const mi = S.moonInfo, f = mi.frac;
    const phase = f < 0.03 ? "new" : f > 0.97 ? "full" : Math.abs(f - 0.5) < 0.06 ? (mi.waxing ? "first quarter" : "last quarter") : `${mi.waxing ? "waxing" : "waning"} ${f < 0.5 ? "crescent" : "gibbous"}`;
    const where = !mi.up ? "below the horizon" : mi.inView ? "in view" : "out of frame";
    if (hudMoon) hudMoon.textContent = `Moon ${phase}, ${Math.round(f * 100)}% lit, ${where}`;
    const names = figs.filter((g) => g.l.length && g.cx > 0 && g.cx < W && g.cy > 0 && g.cy < H).map((g) => g.n).slice(0, 4);
    const when = mode === "tonight" && !fixedTime ? "Tonight's sky" : fixedTime ? "The sky at the given time" : S.dark > 0.9 ? "Your sky, now" : S.sunAlt > 0 ? "Your sky, now, by day" : "Your sky, now, at twilight";
    if (hudSky) hudSky.textContent = `${when}${names.length ? " · " + names.join(" · ") : ""}`;
  }
  if (tonightBtn) {
    tonightBtn.hidden = false;
    tonightBtn.addEventListener("click", () => {
      mode = mode === "live" ? "tonight" : "live";
      tonightBtn.textContent = mode === "live" ? "show tonight" : "show now";
      tonightBtn.setAttribute("aria-pressed", String(mode === "tonight"));
      render(); drawNear(performance.now() / 1000);
    });
  }

  // ---------------------------------------------------------------- names, only for the curious pointer
  let nameTimer;
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const rect = near.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
    let best = null, bd = 90;
    for (const f of figs) { const d = Math.hypot(f.cx - x, f.cy - y); if (d < bd) { bd = d; best = f; } }
    clearTimeout(nameTimer);
    if (best) {
      nameEl.textContent = best.n;
      nameEl.style.left = `${best.cx + rect.left - hero.getBoundingClientRect().left}px`;
      nameEl.style.top = `${best.cy - 26 + rect.top - hero.getBoundingClientRect().top}px`;
      nameEl.classList.add("on");
    }
    nameTimer = setTimeout(() => nameEl.classList.remove("on"), best ? 2200 : 0);
  });

  // ---------------------------------------------------------------- motion: breathing, depth, and the real turning of the sky
  let px = 0, py = 0, tx = 0, ty = 0;
  if (matchMedia("(pointer: fine)").matches) hero.addEventListener("pointermove", (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; });
  function motion(t) {
    px += (tx - px) * 0.03; py += (ty - py) * 0.03;
    const sy = Math.min(scrollY, innerHeight);
    // the sky breathes, very slightly, and its two depths drift against each other
    const br = 1 + 0.009 * Math.sin((t * TAU) / 23), rot = 0.22 * Math.sin((t * TAU) / 41);
    const br2 = 1 + 0.006 * Math.sin((t * TAU) / 29 + 1.7);
    farLayer.style.transform = `translate3d(${px * -8}px, ${py * -6 + sy * 0.22}px, 0) scale(${br}) rotate(${rot}deg)`;
    nearLayer.style.transform = `translate3d(${px * -16}px, ${py * -12 + sy * 0.3}px, 0) scale(${br2})`;
    moonBox.style.transform = `translate3d(${px * -22}px, ${py * -16 + sy * 0.36}px, 0)`;
  }

  let running = false, last = 0, lastRender = performance.now();
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (now - last < 48) return; // ~20 fps: plenty for something this slow
    last = now;
    const t = now / 1000;
    if (!fixedTime && mode === "live" && now - lastRender > 60000) { lastRender = now; render(); } // the sky turns 0.25° a minute
    if (!mol && t > nextMol) spawnMolecule(t);
    drawNear(t);
    motion(t);
  }
  const start = () => { if (!running) { running = true; requestAnimationFrame(frame); } };
  const stop = () => { running = false; };

  layout();
  // a still sky (reduced motion, or a moment given with ?at=) is shown with one molecule already in it
  if (reduceMotion || fixedTime) { spawnMolecule(0); mol.born = -mol.life / 2; }
  drawNear(0);
  if (reduceMotion) return;
  let onScreen = true;
  const sync = () => (onScreen && !document.hidden ? start() : stop());
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); }).observe(hero);
  document.addEventListener("visibilitychange", sync);
  let rz;
  addEventListener("resize", () => {
    clearTimeout(rz);
    rz = setTimeout(() => { if (far.clientWidth !== W || Math.abs(far.clientHeight - H) > 80) { layout(); drawNear(performance.now() / 1000); } }, 250);
  });
})();
