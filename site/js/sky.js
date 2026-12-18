// The sky above the visitor, now, as the desktop draws it: sun, moon, stars, constellations, the Milky Way
// and, among them, a few molecules. It mounts on every <div class="sky" data-sky="hero|band|stage">.
// The place is guessed from the time zone (astro.js), never asked of the browser. Only its 0.1-degree cell leaves the page,
// to this site's own /api/weather; nothing goes to anyone else.

// One plain line for each figure, shown on the sky page when it is pointed at.
const LORE = {
  Orion: "The hunter. Betelgeuse, a red supergiant, is his shoulder; the three belt stars point to Sirius.",
  Taurus: "The bull. Aldebaran is its red eye; the Pleiades ride on its back.",
  Pleiades: "The Seven Sisters: a young cluster about 440 light-years away, seen by eye as a small misty dipper.",
  Gemini: "The twins, Castor and Pollux, side by side in the winter sky.",
  "Canis Major": "The great dog. Sirius, its brightest star, is the brightest star of the night sky.",
  "Canis Minor": "The little dog: little more than Procyon and one companion.",
  Auriga: "The charioteer, a pentagon around Capella, the sixth-brightest star.",
  Perseus: "The hero who carries the head of Medusa; Algol, the demon star, dims every 2.9 days.",
  Cassiopeia: "The queen on her throne: a W that circles the pole.",
  "Ursa Major": "The great bear. Its seven brightest stars are the Plough, or the Big Dipper.",
  "Ursa Minor": "The little bear. Polaris, at the end of its tail, stands almost exactly over the North Pole.",
  Leo: "The lion. Regulus is its heart; the sickle above it is its mane.",
  "Boötes": "The herdsman, driving the bears round the pole. Arcturus is the brightest star north of the equator.",
  Virgo: "The maiden, holding Spica, an ear of wheat.",
  Hercules: "The hero kneeling, with a great globular cluster of hundreds of thousands of stars in his side.",
  Lyra: "The lyre of Orpheus. Vega, one of the brightest stars, was the pole star about 14,000 years ago and will be again in about 12,000 years.",
  Cygnus: "The swan flying down the Milky Way; Deneb, its tail, is one of the most luminous stars known.",
  Aquila: "The eagle. Altair, its bright eye, turns once every nine hours.",
  Scorpius: "The scorpion, with the red supergiant Antares at its heart.",
  Sagittarius: "The archer. Past its teapot lies the centre of our galaxy.",
  Pegasus: "The winged horse, a great square of autumn.",
  Andromeda: "The chained princess. A faint smudge near her is the Andromeda galaxy, 2.5 million light-years away.",
  Crux: "The Southern Cross, smallest of all constellations; its long arm points towards the south pole.",
  Centaurus: "The centaur. Its foot, Alpha Centauri, is the nearest star system to the Sun.",
  Carina: "The keel of the ship Argo. Canopus is the second-brightest star of the night.",
  Eridanus: "The river, winding from Orion's foot to Achernar far in the south.",
  "Piscis Austrinus": "The southern fish, drinking the water poured by Aquarius. Fomalhaut is its mouth.",
};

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

(function skies() {
  let place = guessPlace();
  // the weather outside, asked of this site's own server (never a third party); without it, the page's mood
  let asked = null;
  addEventListener("tlonix:place", () => { place = guessPlace(); asked = null; });
  const realWeather = () => siteMoment().fixed ? Promise.resolve(null) : asked ||= fetch(`/api/weather?lat=${place.lat.toFixed(1)}&lon=${place.lon.toFixed(1)}`).then((res) => (res.ok ? res.json() : null)).then(wxFromApi).catch(() => null);
  function wxFromApi(j) { // {cloud, rain, snow, fog, code}: the server's digest of Open-Meteo; code is the WMO weather code
    const code = j?.code, cloud = j?.cloud ?? 0;
    if (code == null && j?.cloud == null) return null;
    if (j.snow > 0) return "snow";
    if (j.rain > 0) return "rain";
    if (j.fog) return "fog";
    if (code >= 95 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
    if (code === 45 || code === 48) return "fog";
    if (code === 3 || cloud >= 75) return "cloudy";
    if (code === 2 || cloud >= 35) return "thin";
    return "clear";
  }
  const root = document.documentElement;
  const INK = [24, 42, 78]; // by day the sky is a chart: fine ink on luminous paper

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
  const smooth = (a, b, x) => fade(Math.max(0, Math.min(1, (x - a) / (b - a))));
  const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

  // ---- colours the stylesheet owns: the accent, and the ground of the visitor's hour
  function accent() {
    const v = getComputedStyle(root).getPropertyValue("--accent").trim();
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = "#e8c07a"; if (v) c.fillStyle = v;
    const s = c.fillStyle;
    return s[0] === "#" ? [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) : s.match(/[\d.]+/g).slice(0, 3).map(Number);
  }
  function ground() {
    const v = getComputedStyle(root).getPropertyValue("--ground-rgb").split(",").map(Number);
    return v.length === 3 && v.every(Number.isFinite) ? v : [4, 4, 5];
  }
  const isDay = () => root.dataset.phase === "day";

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

  // equatorial unit vector → local horizontal (east, north, up)
  function toHor(v, m) {
    const lstR = m.lst * D2R, c = Math.cos(lstR), s = Math.sin(lstR);
    const xh = v[0] * c + v[1] * s, yh = v[0] * s - v[1] * c, z = v[2]; // hour-angle frame: x to the meridian, y to the west
    const sl = Math.sin(m.lat), cl = Math.cos(m.lat);
    return [-yh, -xh * sl + z * cl, xh * cl + z * sl];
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

  const moonTex = new Image();
  moonTex.decoding = "async";
  moonTex.src = "img/moon.webp";

  // every page's skies, again after each soft navigation; page.signal ends the last page's
  onPage((signal) => {
    const given = siteMoment(); // ?at=<ISO time> freezes the sky at that moment, as the theme does
    const fixedTime = given.fixed ? given.date : null, choice = skyChoice();
    $$(".sky[data-sky]").forEach((el, i) => mount(el, i, { signal, fixedTime, choice }));
  });

  function mount(el, salt, { signal, fixedTime, choice }) {
    const hero = el.dataset.sky === "hero", stage = el.dataset.sky === "stage", rich = hero || stage, host = el.parentElement;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="sky-layer"><canvas></canvas></div><div class="sky-layer sky-near"><canvas></canvas></div>' +
      '<div class="sky-moon"><canvas></canvas></div><div class="sky-wx"><canvas></canvas></div>' + (rich ? '<div class="sky-scrim"></div>' : "") + (stage ? '<div class="sky-lore" aria-live="polite"></div>' : "") + '<div class="sky-name"></div>';
    const [farLayer, nearLayer] = el.querySelectorAll(".sky-layer");
    const far = farLayer.firstChild, near = nearLayer.firstChild, moonBox = el.querySelector(".sky-moon"), moonCv = moonBox.firstChild, nameEl = el.querySelector(".sky-name");
    const fctx = far.getContext("2d", { alpha: false }), nctx = near.getContext("2d");
    const wxCv = el.querySelector(".sky-wx canvas"), wctx = wxCv.getContext("2d");
    const lore = stage ? el.querySelector(".sky-lore") : null;
    const timeOut = hero && $("#sky-time-out"), nowBtn = hero && $("#sky-now"), hand = hero && $(".dial .hand"), realNote = hero && $("#sky-real");
    // offset: minutes ahead of now (or of ?at=) that the visitor has dragged the sky to; null follows the clock.
    // quick: a cheaper sky while the dial turns, the full one when it is let go.
    let offset = null, quick = false, W = 0, H = 0, dpr = 1, cam = null, S = null, day = isDay(), acc = accent();

    function moment() {
      const base = fixedTime || new Date(), date = offset == null ? base : new Date(+base + offset * 6e4);
      const J = jd(date), lst = norm360(gmst(J) + place.lon), lat = place.lat * D2R;
      return { date, J, lst, lat, sun: sunRaDec(J), moon: moonRaDec(J) };
    }
    function tonightOffset() { // minutes until the sky is fully dark: 22:00 local, or none if it already is
      const d = fixedTime || new Date(), t = new Date(d); t.setHours(22, 0, 0, 0);
      const h = minutesOfDay(d) / 60;
      return h >= 22 || h < 4 ? 0 : Math.round((t - d) / 6e4);
    }

    // Where to look: the richest stretch of Milky Way above the horizon, kept clear of the words.
    function chooseView(m) {
      const pts = [];
      for (let l = -180; l < 180; l += 5) {
        const L = l * D2R, w = 0.3 + Math.exp(-((L / 1.1) ** 2)) + 0.3 * Math.exp(-(((L - 1.4) / 0.4) ** 2));
        pts.push({ h: toHor(mulT(EG, [Math.cos(L), Math.sin(L), 0]), m), w });
      }
      const moonH = toHor(eqVec(m.moon.ra, m.moon.dec), m);
      // the words sit lower left on a wide frame, and fill the lower part of a tall one
      const portrait = H > W, clearOf = (q) => (portrait ? q.y < H * 0.4 : q.x > W * 0.5 || q.y < H * 0.3);
      let best = null;
      for (let a = 0; a < 360; a += 10) {
        const c = { ...camera(a * D2R, cam.alt), cx: cam.cx, cy: cam.cy, k: cam.k };
        let score = 0;
        for (const p of pts) {
          if (p.h[2] < 0.12) continue;
          const q = project(p.h, c);
          if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
          score += p.w * (clearOf(q) ? 1 : 0.45) * Math.min(1, p.h[2] * 3);
        }
        if (moonH[2] > 0.08) {
          const q = project(moonH, c);
          if (q && (portrait ? q.x > 80 && q.x < W - 80 && q.y > 130 && q.y < H * 0.36 : q.x > W * 0.55 && q.x < W - 40 - Math.max(90, W * 0.07) && q.y > 40 + H * 0.1 && q.y < H * 0.5)) score += 4;
          else if (q && q.x > 0 && q.x < W && q.y > 0 && q.y < H && !clearOf(q)) score -= 50;
        }
        if (!best || score > best.score) best = { score, az: a * D2R };
      }
      return best.az;
    }

    function layout() {
      dpr = Math.min(devicePixelRatio || 1, 1.75);
      W = far.clientWidth; H = far.clientHeight;
      for (const cv of [far, near, wxCv]) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const portrait = H > W;
      cam = { alt: (portrait ? 42 : 34) * D2R, cx: W * 0.5, cy: H * (portrait ? 0.5 : 0.56), k: Math.max(W, H) * (portrait ? 0.62 : 0.5) };
      render();
    }

    function render() {
      S = moment();
      day = isDay(); acc = accent(); S.ground = ground();
      Object.assign(cam, camera(chooseView(S), cam.alt));
      const sunH = toHor(eqVec(S.sun.ra, S.sun.dec), S);
      S.sunAlt = Math.asin(sunH[2]) * R2D; S.sunH = sunH;
      S.dark = Math.min(1, Math.max(0, (-S.sunAlt - 2) / 14)); // 0 by day, 1 in full night
      S.dim = day ? 0.6 : 0.45 + 0.55 * S.dark; // by day and at twilight the figures stay, as a chart
      if (day) paintDay(); else paintNight();
      paintStars();
      placeFigures();
      paintMoon();
      placeMolecules();
      paintClouds();
    }

    // ---------------------------------------------------------------- the far layer by night and twilight: Milky Way and star dust
    function paintNight() {
      const c = fctx, d = S.dark;
      c.setTransform(1, 0, 0, 1, 0, 0);
      const topC = mix([14, 26, 46], [5, 6, 10], d), lowC = mix([44, 58, 92], [9, 12, 20], d);
      const g = c.createLinearGradient(0, 0, 0, far.height);
      g.addColorStop(0, rgb(topC)); g.addColorStop(0.75, rgb(lowC)); g.addColorStop(1, rgb(mix(lowC, S.ground, 0.5)));
      c.fillStyle = g; c.fillRect(0, 0, far.width, far.height);
      const tw = Math.max(0, 1 - Math.abs(S.sunAlt + 6) / 12); // twilight, where the sun is below the horizon
      if (tw > 0) {
        const q = project([S.sunH[0], S.sunH[1], Math.max(0.02, S.sunH[2])], cam) || { x: W * 0.8, y: H };
        const gx = Math.max(-W * 0.2, Math.min(W * 1.2, q.x)) * dpr, gy = H * dpr * 1.02;
        const rg = c.createRadialGradient(gx, gy, 0, gx, gy, W * dpr * 0.8);
        rg.addColorStop(0, `rgba(240,150,90,${0.2 * tw})`); rg.addColorStop(0.35, `rgba(150,84,96,${0.1 * tw})`); rg.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = rg; c.fillRect(0, 0, far.width, far.height);
        const band = c.createLinearGradient(0, far.height * 0.55, 0, far.height); // the whole horizon warms, not only where the sun went
        band.addColorStop(0, "rgba(220,130,110,0)"); band.addColorStop(1, `rgba(220,130,110,${0.14 * tw})`);
        c.fillStyle = band; c.fillRect(0, 0, far.width, far.height);
      }
      // the Milky Way on a coarse grid: galactic latitude, brightness by longitude, dust by noise
      const cell = quick ? 8 : rich ? 3 : 4, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
      const img = new ImageData(gw, gh), px = img.data, vis = smooth(0.4, 1, d); // only a truly dark sky shows it
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const X = (i * cell - cam.cx) / cam.k, Y = -(j * cell - cam.cy) / cam.k, r2 = X * X + Y * Y, den = 4 + r2;
          const qx = (4 * X) / den, qy = (4 * Y) / den, qz = (4 - r2) / den;
          const e = qx * cam.r[0] + qy * cam.u[0] + qz * cam.f[0], n = qx * cam.r[1] + qy * cam.u[1] + qz * cam.f[1], u = qx * cam.r[2] + qy * cam.u[2] + qz * cam.f[2];
          if (u < -0.02) continue;
          const eq = horToEq(e, n, u, S), gv = mul(EG, eq);
          const b = Math.asin(Math.max(-1, Math.min(1, gv[2]))), l = Math.atan2(gv[1], gv[0]);
          const core = Math.exp(-((l / 0.75) ** 2)), cyg = Math.exp(-(((l - 1.38) / 0.35) ** 2));
          const nz = fbm(eq[0] * 7 + 7, eq[1] * 7, eq[2] * 7, 5);
          // no straight edges: the plane wanders a little, and its width breathes along its length
          const bb = b + (fbm(eq[0] * 2.6 + 11, eq[1] * 2.6, eq[2] * 2.6, 4) - 0.5) * 0.24;
          const sig = (0.085 + 0.12 * core) * (0.7 + 0.6 * nz);
          const band = Math.exp(-((bb / sig) ** 2)), halo = Math.exp(-((bb / (sig * 2.6)) ** 2)), glow = Math.exp(-((bb / (sig * 8)) ** 2));
          if (glow < 0.004) continue;
          const fine = band > 0.05 ? fbm(eq[0] * 34, eq[1] * 34 + 3, eq[2] * 34, 3) : 0.5;
          let I = (0.28 + 0.9 * core + 0.3 * cyg) * (band * (0.15 + 2.1 * nz ** 2.4) * (0.55 + 0.9 * fine ** 1.5) + halo * 0.24 + glow * 0.1);
          const lanes = smooth(0.52, 0.7, fbm(eq[0] * 16 + 3, eq[1] * 16, eq[2] * 16, 4)) * band; // the finer dust
          I *= 1 - 0.55 * lanes;
          const rift = Math.exp(-(((l - 0.55) / 0.75) ** 2)) * Math.exp(-(((b - 0.018) / (0.022 + 0.02 * nz)) ** 2)) * (0.4 + 0.9 * fbm(eq[0] * 9, eq[1] * 9, eq[2] * 9 + 5, 4));
          I *= (1 - Math.min(0.85, rift)) * Math.min(1, Math.max(0, u * 9)) * vis; // the rift; extinction near the horizon; daylight
          const warm = core * 0.85, k = (j * gw + i) * 4;
          px[k] = 190 + 55 * warm; px[k + 1] = 190 + 25 * warm; px[k + 2] = 205 - 40 * warm; px[k + 3] = Math.min(255, I * 150);
        }
      }
      const tmp = document.createElement("canvas"); tmp.width = gw; tmp.height = gh; tmp.getContext("2d").putImageData(img, 0, 0);
      c.save(); c.globalCompositeOperation = "lighter"; c.imageSmoothingQuality = "high";
      c.drawImage(tmp, 0, 0, gw * cell * dpr, gh * cell * dpr);
      c.globalAlpha = 0.5; c.filter = `blur(${10 * dpr}px)`; c.drawImage(tmp, 0, 0, gw * cell * dpr, gh * cell * dpr); c.filter = "none";
      c.restore();
    }

    // ---------------------------------------------------------------- the far layer by day: high, luminous, a little cirrus
    function paintDay() {
      const c = fctx, hi = smooth(4, 34, S.sunAlt); // 0 with the sun low, 1 high
      c.setTransform(1, 0, 0, 1, 0, 0);
      const zen = mix([138, 170, 208], [96, 146, 206], hi), mid = mix([206, 210, 222], [170, 200, 232], hi), hor = mix([246, 230, 214], [226, 235, 245], hi);
      const g = c.createLinearGradient(0, 0, 0, far.height);
      g.addColorStop(0, rgb(zen)); g.addColorStop(0.5, rgb(mid)); g.addColorStop(0.82, rgb(hor)); g.addColorStop(1, rgb(S.ground));
      c.fillStyle = g; c.fillRect(0, 0, far.width, far.height);
      // the glare around the sun, wherever it stands relative to the frame
      const q = project(S.sunH, cam);
      if (q) {
        const gx = Math.max(-W * 0.3, Math.min(W * 1.3, q.x)) * dpr, gy = Math.max(-H * 0.4, q.y) * dpr, R = Math.max(W, H) * dpr;
        const rg = c.createRadialGradient(gx, gy, 0, gx, gy, R * 0.9);
        rg.addColorStop(0, "rgba(255,252,242,0.75)"); rg.addColorStop(0.18, "rgba(255,250,238,0.32)"); rg.addColorStop(0.6, "rgba(255,250,240,0.08)"); rg.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = rg; c.fillRect(0, 0, far.width, far.height);
      }
      // cirrus: long combed wisps, the day's own, fading towards the horizon
      const cell = quick ? 8 : 4, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), img = new ImageData(gw, gh), px = img.data;
      const seed = Math.floor(S.date / 864e5) % 97, ang = -0.35 + 0.25 * Math.sin(seed), ca = Math.cos(ang), sa = Math.sin(ang);
      for (let j = 0; j < gh; j++) {
        const fadeLow = 1 - smooth(0.45, 0.85, j / gh);
        if (fadeLow <= 0) continue;
        for (let i = 0; i < gw; i++) {
          const x = (i * cell) / W, y = (j * cell) / W, u = x * ca + y * sa, v = -x * sa + y * ca;
          const n = fbm(u * 2.2 + seed, v * 9, seed * 0.37, 3);
          const w = fbm(u * 3.5 + n * 1.6, v * 26 + n * 3, seed * 0.37 + 4, 4);
          const I = smooth(0.5, 0.78, w) * smooth(0.42, 0.62, n) * fadeLow;
          if (I < 0.01) continue;
          const k = (j * gw + i) * 4;
          px[k] = 255; px[k + 1] = 255; px[k + 2] = 255; px[k + 3] = I * 150;
        }
      }
      const tmp = document.createElement("canvas"); tmp.width = gw; tmp.height = gh; tmp.getContext("2d").putImageData(img, 0, 0);
      c.save(); c.imageSmoothingQuality = "high"; c.filter = "blur(1.5px)";
      c.drawImage(tmp, 0, 0, gw * cell * dpr, gh * cell * dpr); c.filter = "none";
      c.restore();
    }

    // star dust, fixed to the sky: light by night, ink by day (only the brighter ones)
    function paintStars() {
      const c = fctx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (let i = 0, step = (rich ? 1 : 2) * (quick ? 4 : 1); i < field.length; i += step) {
        const s = field[i];
        if (day || S.dark < 1 - s.a * 1.25) continue;
        const h = toHor(s.v, S); if (h[2] < 0) continue;
        const q = project(h, cam); if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
        const a = s.a * S.dim * Math.min(1, h[2] * 6) * smooth(1 - s.a * 1.25, 1.1 - s.a * 1.25, S.dark);
        if (a < 0.02) continue;
        c.fillStyle = day ? rgba(INK, a) : s.warm > 0 ? `rgba(255,221,186,${a})` : s.warm < 0 ? `rgba(196,214,255,${a})` : `rgba(236,240,255,${a})`;
        if (s.s > 1) { c.beginPath(); c.arc(q.x, q.y, 0.95, 0, TAU); c.fill(); }
        else c.fillRect(q.x, q.y, s.s, s.s);
      }
    }

    // ---------------------------------------------------------------- the near layer: figures, bright stars, molecules
    let figs = [], twinklers = [], mols = [], hotName = null;
    function placeFigures() {
      figs = [];
      for (const f of catalog) {
        const pts = f.v.map(({ v, mag }) => { const h = toHor(v, S); if (h[2] < 0.01) return null; const q = project(h, cam); return q && { ...q, mag, alt: h[2] }; });
        const on = pts.filter((p) => p && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40);
        if (!on.length) continue;
        figs.push({ n: f.n, pts, l: f.l, cx: on.reduce((a, p) => a + p.x, 0) / on.length, cy: on.reduce((a, p) => a + p.y, 0) / on.length });
      }
      const r = mulberry32(42);
      twinklers = figs.flatMap((f) => f.pts.filter(Boolean).map((p) => ({ ...p, fig: f.n }))).map((p) => ({ ...p, ph: r() * TAU, sp: 0.6 + r() * 1.4 }));
    }

    // Molecules hang among the stars as constellations of their own: bonds that stop short of their atoms,
    // double bonds as two hairlines, heteroatoms as small crossed stars, nitrogen in the accent.
    // The choice and the places change once a day, and avoid the words, the moon and the real figures.
    function molSprite(m, bond, rot) {
      const atoms = Object.entries(m.atoms);
      const mx = atoms.reduce((a, [, p]) => a + p[0], 0) / atoms.length, my = atoms.reduce((a, [, p]) => a + p[1], 0) / atoms.length;
      const ext = Math.max(...atoms.map(([, p]) => Math.hypot(p[0] - mx, p[1] - my))) * bond + 12, side = Math.ceil(ext * 2);
      const cv = document.createElement("canvas"); cv.width = cv.height = Math.ceil(side * dpr);
      const g = cv.getContext("2d");
      const cr = Math.cos(rot), sr = Math.sin(rot), P0 = {}, vib = {};
      for (const [id, [x, y]] of atoms) {
        const dx = (x - mx) * bond, dy = -(y - my) * bond;
        P0[id] = [side / 2 + dx * cr - dy * sr, side / 2 + dx * sr + dy * cr];
        vib[id] = [Math.random() * TAU, Math.random() * TAU, 1.3 + Math.random() * 1.6]; // each atom its own small tremor
      }
      // thermal motion: every atom trembles a third of a pixel, so the bonds stretch and relax a hair
      function paint(t) {
        const P = {};
        for (const id in P0) { const [a, b, w] = vib[id]; P[id] = [P0[id][0] + SKY.mol.tremor * Math.sin(t * w + a), P0[id][1] + SKY.mol.tremor * Math.sin(t * w * 1.13 + b)]; }
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const line = day ? rgba(INK, 0.22) : rgba(SKY.lines.colour, 0.22), star = day ? INK : SKY.stars.colour;
      g.lineCap = "round"; g.lineWidth = SKY.mol.bondWidth; g.strokeStyle = line;
      for (const [a, b, order] of m.bonds) {
        const [x1, y1] = P[a], [x2, y2] = P[b], d = Math.hypot(x2 - x1, y2 - y1) || 1, k2 = 3.8 / d;
        const nx = (-(y2 - y1) / d) * 1.7, ny = ((x2 - x1) / d) * 1.7;
        for (const o of order === 2 ? [1, -1] : [0]) {
          g.beginPath(); g.moveTo(x1 + (x2 - x1) * k2 + nx * o, y1 + (y2 - y1) * k2 + ny * o); g.lineTo(x2 - (x2 - x1) * k2 + nx * o, y2 - (y2 - y1) * k2 + ny * o); g.stroke();
        }
      }
      for (const [id, [px, py]] of Object.entries(P)) {
        const hetero = atomOf(id) !== "C", [a, b, w] = vib[id], mag = hetero ? 3 : 4.2;
        const tw = SKY.mol.twinkle, flick = reduceMotion ? 0.9 : 1 - tw + tw * Math.sin(t * w * 0.8 + a) * Math.sin(t * w * 0.3 + b * 2);
        g.fillStyle = rgba(star, Math.min(1, SKY.stars.alpha(mag) * 2.2) * flick); g.beginPath(); g.arc(px, py, SKY.stars.radius(mag), 0, TAU); g.fill();
      }
      }
      paint(0);
      return { cv, side, r: ext - 12, paint };
    }
    let molKey = "";
    function placeMolecules() {
      // they stay put while the hour is dragged, unless the moon comes to sit on one
      const today = Math.floor((fixedTime || new Date()) / 864e5), key = `${W}x${H}|${today}|${day}`;
      const hidden = (m) => S.moonAt && Math.hypot(S.moonAt.x - m.x, S.moonAt.y - m.y) < S.moonAt.r + m.r;
      if (key === molKey && !mols.some(hidden)) return;
      molKey = key;
      const wide = W > 760, n = 1;
      const r = mulberry32(today * 31 + salt * 7 + 5);
      // one of a family at a time: two indoles side by side read as one figure twice
      const family = (m) => (m.atoms.N1 && m.atoms.C3a ? "indole" : m.atoms.p0 ? "ring" : Object.keys(m.atoms)[0]);
      const names = [], seen = new Set();
      // the page's own order (molecules.js), so its sky and its margins never show the same one
      const order = typeof moleculeOrder === "function" ? moleculeOrder(fixedTime ? new Date(fixedTime) : new Date()) : Object.keys(MOLECULES);
      for (const k of salt ? [order.at(-salt)] : order) {
        const f = family(MOLECULES[k]);
        if (!seen.has(f) && names.length < n) { names.push(k); seen.add(f); }
      }
      const bond = Math.max(12, Math.min(22, Math.min(W, H) * 0.024));
      // the free part of the frame (canvas coordinates; the layers bleed 40px past the host)
      const zone = wide ? { x0: W * 0.62, x1: W - 70, y0: 90, y1: H * (rich ? 0.62 : 0.55) } : { x0: 50, x1: W - 50, y0: 100, y1: H * 0.34 };
      const avoid = twinklers.map((p) => [p.x, p.y, 22]);
      for (const f of figs) for (const [ia, ib] of f.l) { // the lines too, not only their stars
        const a = f.pts[ia], b = f.pts[ib];
        if (!a || !b) continue;
        const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16);
        for (let i = 1; i < n; i++) avoid.push([a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, 10]);
      }
      if (S.moonAt) avoid.push([S.moonAt.x, S.moonAt.y, S.moonAt.r + 30]);
      mols = [];
      for (const k of names) {
        const m = MOLECULES[k], sp = molSprite(m, bond, (r() - 0.5) * Math.PI);
        let best = null;
        for (let t = 0; t < 90; t++) {
          const x = zone.x0 + sp.r + r() * Math.max(1, zone.x1 - zone.x0 - 2 * sp.r), y = zone.y0 + sp.r + r() * Math.max(1, zone.y1 - zone.y0 - 2 * sp.r);
          let clear = Infinity;
          for (const [ax, ay, ar] of avoid) clear = Math.min(clear, Math.hypot(ax - x, ay - y) - ar - sp.r * 0.75);
          if (!best || clear > best.clear) best = { x, y, clear };
        }
        if (best.clear < 0) continue; // no clear sky for it tonight: better none than one on top of Orion
        mols.push({ ...sp, n: m.name, x: best.x, y: best.y, ph: r() * TAU });
        avoid.push([best.x, best.y, sp.r + 24]);
      }
    }

    const born = performance.now();
    function drawNear(t) {
      const c = nctx;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, near.width, near.height); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const draw = reduceMotion ? 1 : Math.min(1, Math.max(0, ((performance.now() - born) / 1000 - 0.8) / 4.5)); // figures draw themselves in once
      c.lineWidth = 0.6;
      const inView = (q) => q && q.x >= 0 && q.x <= W && q.y >= 0 && q.y <= H;
      const lineCol = day ? INK : [214, 222, 245];
      for (const f of figs) {
        const hot = f.n === hotName, al = (hot ? (day ? SKY.lines.hotDay : SKY.lines.hotNight) : day ? SKY.lines.dayAlpha : SKY.lines.nightAlpha * smooth(SKY.dusk.starsFrom, SKY.dusk.starsFull, S.dark)) * draw;
        if (al < 0.005) continue;
        for (const [ia, ib] of f.l) {
          const a = f.pts[ia], b = f.pts[ib];
          if (!inView(a) || !inView(b)) continue;
          const g = c.createLinearGradient(a.x, a.y, b.x, b.y);
          g.addColorStop(0, rgba(lineCol, al * 0.2)); g.addColorStop(0.5, rgba(lineCol, al)); g.addColorStop(1, rgba(lineCol, al * 0.2));
          c.strokeStyle = g; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        }
      }
      for (const s of twinklers) {
        if (day && s.fig !== hotName) continue;
        if (!day && S.dark < 1 - Math.max(0.2, (3.6 - s.mag) / 3.6)) continue; // twilight: the bright ones first
        const base = SKY.stars.alpha(s.mag) * S.dim * Math.min(1, s.alt * 5);
        const rad = SKY.stars.radius(s.mag);
        if (day) { c.fillStyle = rgba(INK, 0.7 * base); c.beginPath(); c.arc(s.x, s.y, rad * 0.85, 0, TAU); c.fill(); continue; }
        const tw = SKY.stars.twinkle(s.alt); // scintillation: more air, more shimmer
        const a = base * (reduceMotion ? 0.9 : 1 - tw + tw * Math.sin(t * s.sp + s.ph) * Math.sin(t * s.sp * 0.37 + s.ph * 2));
        if (s.mag < 1.5) { const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, rad * 6); g.addColorStop(0, `rgba(230,236,255,${0.22 * a})`); g.addColorStop(1, "rgba(230,236,255,0)"); c.fillStyle = g; c.fillRect(s.x - rad * 6, s.y - rad * 6, rad * 12, rad * 12); }
        c.fillStyle = `rgba(242,245,255,${a})`; c.beginPath(); c.arc(s.x, s.y, rad, 0, TAU); c.fill();
      }
      // never brighter than the constellations: bond lines land at their line alpha, atoms at a faint star's
      const molA = (day ? SKY.mol.dayAlpha : SKY.mol.nightAlpha * smooth(0.2, 0.9, S.dark)) * draw;
      for (const m of mols) {
        // like thermal motion: a breath of a percent, and a degree of turn over minutes
        const k = reduceMotion ? 1 : 1 + SKY.mol.breathe * Math.sin(t * 0.9 + m.ph) + (SKY.mol.breathe / 2) * Math.sin(t * 2.3 + m.ph * 3), rot = reduceMotion ? 0 : SKY.mol.turn * Math.sin(t / 240 + m.ph);
        if (!reduceMotion) m.paint(t);
        c.globalAlpha = m.n === hotName ? Math.max(molA, day ? 0.5 : SKY.mol.hotAlpha) : molA;
        c.save(); c.translate(m.x, m.y); c.rotate(rot); c.scale(k, k);
        c.drawImage(m.cv, -m.side / 2, -m.side / 2, m.side, m.side);
        c.restore();
      }
      c.globalAlpha = 1;
    }

    // ---------------------------------------------------------------- the moon: our painted face (img/moon.webp), lit for its phase
    let moonAlb = null, moonAlbSz = 0;
    function albedoAt(sz) {
      if (!moonTex.complete || !moonTex.naturalWidth) return null;
      if (moonAlbSz === sz) return moonAlb;
      const t = document.createElement("canvas"); t.width = t.height = sz;
      const tc = t.getContext("2d"); tc.drawImage(moonTex, 0, 0, sz, sz);
      moonAlb = tc.getImageData(0, 0, sz, sz).data; moonAlbSz = sz;
      return moonAlb;
    }
    function paintMoon() {
      const mh = toHor(eqVec(S.moon.ra, S.moon.dec), S);
      const q = mh[2] > 0.03 ? project(mh, cam) : null;
      const sv = eqVec(S.sun.ra, S.sun.dec), mv = eqVec(S.moon.ra, S.moon.dec);
      const elong = Math.acos(Math.max(-1, Math.min(1, mv.reduce((a, x, i) => a + x * sv[i], 0))));
      const frac = (1 - Math.cos(elong)) / 2;
      S.moonInfo = { frac, waxing: norm360(S.moon.ra - S.sun.ra) < 180, up: mh[2] > 0, inView: !!(q && q.x > 40 && q.x < W - 40 && q.y > 40 && q.y < H * 0.85) };
      S.moonAt = null;
      if (!S.moonInfo.inView) { moonBox.style.display = "none"; return; }
      moonBox.style.display = "";
      // the direction of the sun on screen, seen from the moon
      const tv = mv.map((x, i) => x + (sv[i] - x * Math.cos(elong)) * 0.02), qt = project(toHor(tv, S), cam);
      let dx = qt ? qt.x - q.x : 1, dy = qt ? qt.y - q.y : 0; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const D = Math.round(Math.max(44, Math.min(96, Math.min(W, H) * 0.075))), box = D * 4;
      S.moonAt = { x: q.x, y: q.y, r: D / 2 };
      moonBox.style.width = moonBox.style.height = `${box}px`;
      moonBox.style.left = `${q.x - box / 2 - 40}px`; moonBox.style.top = `${q.y - box / 2 - 40}px`; // the sky layers bleed 40px past the host
      const P = Math.round(box * dpr); moonCv.width = moonCv.height = P;
      const c = moonCv.getContext("2d"), R = (D / 2) * dpr, C0 = P / 2;
      if (!day) {
        const hg = c.createRadialGradient(C0, C0, R * 0.9, C0, C0, P / 2);
        hg.addColorStop(0, `rgba(215,222,240,${0.16 * frac * S.dim + 0.02})`); hg.addColorStop(0.35, `rgba(190,200,230,${0.05 * frac})`); hg.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = hg; c.fillRect(0, 0, P, P);
      }
      const sz = Math.ceil(R * 2) + 2, img = c.createImageData(sz, sz), px = img.data, x0 = C0 - sz / 2, tex = albedoAt(sz);
      const Lx = Math.sin(elong) * dx, Ly = -Math.sin(elong) * dy, Lz = -Math.cos(elong);
      const earthK = day ? 0 : 0.06 * (1 - frac) ** 2; // earthshine: strong at a thin crescent, gone near full, drowned by day
      for (let j = 0; j < sz; j++) for (let i = 0; i < sz; i++) {
        const u = (i + 0.5 - sz / 2) / R, v = -(j + 0.5 - sz / 2) / R, r2 = u * u + v * v;
        if (r2 > 1) continue;
        const nz = Math.sqrt(1 - r2), k = (j * sz + i) * 4;
        let ar = 0.86, ag = 0.85, ab = 0.82; // a plain disc until the painted face has loaded
        if (tex) { ar = tex[k] / 205; ag = tex[k + 1] / 205; ab = tex[k + 2] / 205; }
        const ndl = u * Lx + v * Ly + nz * Lz;
        const lit = Math.max(0, Math.min(1, (ndl + 0.05) / 0.1));
        const shade = lit * (0.62 + 0.38 * Math.sqrt(Math.max(0, ndl)));
        const earth = earthK * (1 - lit), edge = Math.min(1, (1 - Math.sqrt(r2)) * R * 1.2);
        px[k] = Math.min(255, ar * (250 * shade + 120 * earth)); px[k + 1] = Math.min(255, ag * (248 * shade + 138 * earth)); px[k + 2] = Math.min(255, ab * (240 * shade + 168 * earth));
        px[k + 3] = 255 * edge * Math.min(1, shade + earth * 9) * (day ? 0.85 : 1);
      }
      const tmp = document.createElement("canvas"); tmp.width = tmp.height = sz; tmp.getContext("2d").putImageData(img, 0, 0);
      c.drawImage(tmp, x0, x0);
    }
    moonTex.addEventListener("load", () => { moonAlbSz = 0; if (S) paintMoon(); });

    // ---------------------------------------------------------------- the hour: a clock in the dock, a large dial behind it
    // The visitor may turn the sky to another hour: the sky, and the page's light with it, follow. "Now" gives the clock back.
    // Both dials are 24-hour faces with noon at the top and midnight at the bottom, so the morning is on the left, as the sun rises.
    const clock = (d) => { try { return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: place.tz }); } catch { return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } };
    const minuteOfDay = minutesOfDay;
    const onRing = (mod, r) => { const a = (mod / 1440) * TAU + Math.PI; return [r * Math.sin(a), -r * Math.cos(a)]; };
    function sunTimes(base) { // the minutes of the day when the sun's upper edge crosses the horizon
      const d0 = new Date(base); d0.setHours(0, 0, 0, 0);
      let rise = null, set = null, prev = null;
      for (let m = 0; m <= 1440; m += 4) {
        const J = jd(new Date(+d0 + m * 6e4)), s = sunRaDec(J), a = altitude(s.ra, s.dec, place.lat, norm360(gmst(J) + place.lon)) + 0.833;
        if (prev != null && prev < 0 && a >= 0) rise = m;
        if (prev != null && prev >= 0 && a < 0) set = m;
        prev = a;
      }
      return { rise, set };
    }
    const big = hero ? $("#bigdial") : null;
    function drawBigDial() {
      if (!big) return;
      const ticks = [];
      for (let h = 0; h < 24; h++) {
        const [x1, y1] = onRing(h * 60, h % 6 ? 98 : 94), [x2, y2] = onRing(h * 60, 104);
        ticks.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"${h % 6 ? "" : ' class="major"'}/>`);
        if (h % 3 === 0) { const [tx, ty] = onRing(h * 60, 80); ticks.push(`<text x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" text-anchor="middle">${h}</text>`); }
      }
      $(".bd-ticks", big).innerHTML = ticks.join("");
      const { rise, set } = sunTimes(fixedTime || new Date()), sun = $(".tp-sun", big.parentElement);
      if (rise != null && set != null) {
        const [rx, ry] = onRing(rise, 104), [sx, sy] = onRing(set, 104), night = (rise - set + 1440) % 1440;
        $(".bd-night", big).setAttribute("d", `M${sx.toFixed(1)} ${sy.toFixed(1)}A104 104 0 ${night > 720 ? 1 : 0} 1 ${rx.toFixed(1)} ${ry.toFixed(1)}`);
        $(".bd-rise", big).setAttribute("cx", rx.toFixed(1)); $(".bd-rise", big).setAttribute("cy", ry.toFixed(1));
        $(".bd-set", big).setAttribute("cx", sx.toFixed(1)); $(".bd-set", big).setAttribute("cy", sy.toFixed(1));
        const t = (m) => clock(atMinuteOfDay(fixedTime || new Date(), m));
        sun.textContent = `Sunrise ${t(rise)} · sunset ${t(set)}, where you are`;
      } else { $(".bd-sun", big).style.display = "none"; sun.textContent = ""; }
    }
    function setOffset(min, isQuick) {
      offset = min; quick = !!isQuick;
      const at = moment().date, phase = phaseAt(at, place).phase;
      if (root.dataset.phase !== phase) root.dataset.phase = phase;
      render(); drawNear(performance.now() / 1000);
      if (!isQuick && hero && !fixedTime) saveSkyChoice({ mod: offset == null ? null : minuteOfDay(at) });
      if (!hero) return;
      const mod = minuteOfDay(at), deg = (mod / 1440) * 360 + 180;
      if (timeOut) timeOut.textContent = clock(at);
      if (hand) hand.style.transform = `rotate(${deg}deg)`;
      if (nowBtn) nowBtn.hidden = offset == null || !!fixedTime;
      if (realNote) $("span", realNote).textContent = offset == null ? "now" : `at ${clock(at)}`;
      if (big) {
        big.setAttribute("aria-valuenow", String(mod));
        big.setAttribute("aria-valuetext", offset == null ? `now, ${clock(at)}` : `${clock(at)}, ${phase}`);
        $(".bd-hand", big).style.transform = $(".bd-knob", big).style.transform = `rotate(${deg - 180}deg)`;
        $(".bd-time", big).textContent = clock(at);
        $(".bd-phase", big).textContent = offset == null ? "now" : phase;
      }
    }
    // a time of day becomes the nearest moment with that clock reading
    const toOffset = (mod) => { const base = fixedTime || new Date(); return Math.round((atMinuteOfDay(base, mod) - base) / 6e4); };
    if (nowBtn) nowBtn.addEventListener("click", () => setOffset(null));
    if (big) {
      drawBigDial();
      $(".tp-now", big.parentElement).addEventListener("click", () => setOffset(null));
      const modAt = (ev) => {
        const r = big.getBoundingClientRect(), a = Math.atan2(ev.clientX - (r.left + r.width / 2), -(ev.clientY - (r.top + r.height / 2)));
        return ((a / TAU) * 1440 + 720 + 1440) % 1440;
      };
      big.addEventListener("pointerdown", (e) => {
        e.preventDefault(); big.setPointerCapture(e.pointerId);
        const x0 = e.clientX, y0 = e.clientY;
        let moved = false, lastQuick = 0;
        const turn = (ev) => {
          if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6) moved = true;
          if (!moved || performance.now() - lastQuick < 70) return;
          lastQuick = performance.now();
          setOffset(toOffset(Math.round(modAt(ev) / 5) * 5 % 1440), true);
        };
        big.addEventListener("pointermove", turn);
        big.addEventListener("pointerup", (ev) => {
          big.removeEventListener("pointermove", turn);
          const mod = moved ? Math.round(modAt(ev) / 5) * 5 : Math.round(modAt(ev) / 60) * 60; // a tap lands on the hour
          setOffset(toOffset(mod % 1440));
        }, { once: true });
      });
      big.addEventListener("keydown", (e) => {
        const step = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: 60, PageDown: -60 }[e.key];
        if (e.key === "Home") { e.preventDefault(); setOffset(null); return; }
        if (!step) return;
        e.preventDefault();
        setOffset(toOffset((minuteOfDay(moment().date) + step + 1440) % 1440));
      });
    }

    // ---------------------------------------------------------------- weather: the real sky's, or the one chosen
    // Clouds cover the stars as real clouds do; rain and snow fall through them; fog veils all but the brightest.
    // a page has a mood of its own (mist on the manual, thin cloud on the mission) until the visitor chooses
    let weather = choice.wx || el.dataset.mood || "clear", drops = [];
    const COVER = { clear: 0, thin: 0.36, cloudy: 0.72, rain: 0.9, snow: 0.78, fog: 0 };
    const cloudCv = document.createElement("canvas");
    // what the sky is doing, for anything drawn beneath it (the Worlds): light, sun, moon and weather
    function tell() {
      if (!S) return;
      const q = S.sunH && project([S.sunH[0], S.sunH[1], Math.max(0.02, S.sunH[2])], cam);
      el.skyState = {
        day, dark: S.dark, sunAlt: S.sunAlt, sunX: q ? q.x / W : 0.8, weather, moonAt: S.moonAt, moonFrac: S.moonInfo?.frac ?? 0,
        canvases: [far, near], bleed: 40,
      };
      el.dispatchEvent(new CustomEvent("sky:state", { detail: el.skyState }));
    }
    function paintClouds() {
      queueMicrotask(tell);
      el.dataset.wx = weather;
      const cover = COVER[weather];
      if (cover) {
        const cw = Math.ceil(W / 8), ch = Math.ceil(H / 8), cx = cloudCv.getContext("2d"), img = cx.createImageData(cw, ch);
        cloudCv.width = cw; cloudCv.height = ch;
        const lit = day ? [246, 248, 252] : [58, 66, 88], shade = day ? [190, 198, 212] : [20, 24, 36];
        for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
          const n = fbm(i / 26, j / 15, 7.3, 5), a = smooth(1 - cover - 0.08, 1 - cover + 0.3, n);
          const c = mix(shade, lit, smooth(0.35, 0.8, n) * (1 - j / ch * 0.4)), k = (j * cw + i) * 4;
          img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = Math.round(a * 255 * (0.55 + 0.45 * (1 - j / ch)));
        }
        cx.putImageData(img, 0, 0);
      }
      const r = mulberry32(99), n = weather === "rain" ? 140 : weather === "snow" ? 110 : 0;
      drops = Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, v: 0.6 + r() * 0.6, s: r() }));
      drawWeather(0);
    }
    let lastT = 0;
    function drawWeather(t) {
      const c = wctx, dt = Math.min(0.1, t - lastT || 0);
      lastT = t;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, wxCv.width, wxCv.height); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (COVER[weather]) {
        c.imageSmoothingQuality = "high";
        const drift = reduceMotion ? 0 : (t * 4) % W; // clouds travel slowly east
        c.drawImage(cloudCv, drift, 0, W, H); c.drawImage(cloudCv, drift - W, 0, W, H);
      }
      if (weather === "fog") {
        const g = c.createLinearGradient(0, 0, 0, H);
        const f = day ? "236,240,246" : "70,78,96";
        g.addColorStop(0, `rgba(${f},0.28)`); g.addColorStop(0.6, `rgba(${f},0.55)`); g.addColorStop(1, `rgba(${f},0.7)`);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
      if (weather === "rain") {
        c.strokeStyle = day ? "rgba(70,86,110,0.35)" : "rgba(190,205,230,0.28)"; c.lineWidth = 1; c.beginPath();
        for (const d of drops) {
          d.y += d.v * 900 * dt; d.x += d.v * 120 * dt;
          if (d.y > H) { d.y -= H + 20; d.x = (d.x * 7.31) % W; }
          c.moveTo(d.x, d.y); c.lineTo(d.x - 2.5 * d.v, d.y - 16 * d.v);
        }
        c.stroke();
      }
      if (weather === "snow") {
        c.fillStyle = day ? "rgba(120,134,156,0.55)" : "rgba(236,240,250,0.75)";
        for (const d of drops) {
          d.y += d.v * 40 * dt; d.x += Math.sin(t * 0.7 + d.s * 9) * 14 * dt;
          if (d.y > H) { d.y -= H + 10; }
          c.beginPath(); c.arc(d.x, d.y, 0.8 + d.s * 1.6, 0, TAU); c.fill();
        }
      }
    }
    // The real sky is the default and always one tap away: the menu's first line names what it is now.
    const WX_SAY = { clear: "clear", thin: "light cloud", cloudy: "cloud", rain: "rain", snow: "snow", fog: "fog" };
    const wxBtn = hero ? $("#sky-wx") : null, wxMenu = hero ? $("#wx-menu") : null, wxBack = hero ? $("#sky-wx-real") : null;
    let picked = choice.wx || null, real = null;
    const fallback = () => el.dataset.mood || "clear";
    function syncWx() {
      if (!wxBtn || !wxMenu) return;
      wxBtn.dataset.now = weather;
      $$("[data-wx]", wxMenu).forEach((x) => x.setAttribute("aria-checked", String(picked ? x.dataset.wx === picked : x.dataset.wx === "real")));
      $(".wx-real-now", wxMenu).textContent = real ? ` · ${WX_SAY[real]}` : "";
      $(".sr", wxBtn).textContent = picked ? `Weather: ${WX_SAY[picked]}, chosen` : `Weather: the real sky${real ? `, ${WX_SAY[real]}` : ""}`;
      if (wxBack) wxBack.hidden = !picked;
    }
    function chooseWx(w) {
      picked = w === "real" ? null : w;
      saveSkyChoice({ wx: picked });
      weather = picked || real || fallback();
      syncWx(); paintClouds();
    }
    if (wxMenu) $$("[data-wx]", wxMenu).forEach((b) => b.addEventListener("click", () => {
      chooseWx(b.dataset.wx);
      wxMenu.hidden = true; wxBtn.setAttribute("aria-expanded", "false"); wxBtn.focus();
    }));
    wxBack?.addEventListener("click", () => { chooseWx("real"); wxBtn.focus(); });
    syncWx();
    realWeather().then((w) => { if (!w || signal.aborted) return; real = w; if (!picked) { weather = w; if (W) paintClouds(); } syncWx(); });
    // another place: its sky, its Moon, its clock and its weather
    addEventListener("tlonix:place", () => {
      render(); drawNear(performance.now() / 1000);
      if (hero) setOffset(offset);
      realWeather().then((w) => { if (signal.aborted) return; real = w; if (!picked) { weather = w || fallback(); paintClouds(); } syncWx(); });
    }, { signal });

    // ---------------------------------------------------------------- names, only for the curious pointer
    let nameTimer;
    const nameAt = (e) => {
      if (el.dataset.wx !== "clear" && el.dataset.wx !== "fog") return; // behind clouds there is nothing to name
      const rect = near.getBoundingClientRect(), hr = el.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
      let best = null, bd = 90;
      for (const f of figs) { const d = Math.hypot(f.cx - x, f.cy - y); if (d < bd) { bd = d; best = { n: f.n, x: f.cx, y: f.cy - 26 }; } }
      for (const m of mols) if (Math.hypot(m.x - x, m.y - y) < m.r + 10) best = { n: m.n, x: m.x, y: m.y - m.r - 16 };
      if (S.moonAt && Math.hypot(S.moonAt.x - x, S.moonAt.y - y) < S.moonAt.r + 16) {
        const f = S.moonInfo.frac;
        best = { n: "The Moon", x: S.moonAt.x, y: S.moonAt.y - S.moonAt.r - 18, lore: `${Math.round(f * 100)}% lit, ${f > 0.97 ? "full" : f < 0.03 ? "new" : S.moonInfo.waxing ? "waxing" : "waning"}. Its place and phase are computed for this moment; the face is our own painting.` };
      }
      if (stage && lore) {
        const fig = best && !best.lore ? figs.find((g) => g.n === best.n) : null;
        const text = !best ? "" : best.lore || LORE[best.n] || "";
        if (text || !best) lore.innerHTML = best ? `<b>${best.n}</b> ${text}` : lore.innerHTML;
      }
      clearTimeout(nameTimer);
      if ((best?.n ?? null) !== hotName) { hotName = best?.n ?? null; drawNear(performance.now() / 1000); }
      if (best) {
        nameEl.textContent = best.n;
        nameEl.style.left = `${best.x + rect.left - hr.left}px`;
        nameEl.style.top = `${best.y + rect.top - hr.top}px`;
        nameEl.classList.add("on");
      }
      nameTimer = setTimeout(() => { nameEl.classList.remove("on"); hotName = null; drawNear(performance.now() / 1000); }, best ? 2200 : 0);
    };
    host.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") nameAt(e); });
    host.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" && !e.target.closest("a, button, input, .dock")) nameAt(e); });

    // ---------------------------------------------------------------- motion: breathing, depth, and the real turning of the sky
    let px = 0, py = 0, tx = 0, ty = 0;
    if (matchMedia("(pointer: fine)").matches) host.addEventListener("pointermove", (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; });
    function motion(t) {
      px += (tx - px) * 0.03; py += (ty - py) * 0.03;
      const sy = Math.min(scrollY, innerHeight);
      const br = 1 + 0.009 * Math.sin((t * TAU) / 23), rot = 0.22 * Math.sin((t * TAU) / 41), br2 = 1 + 0.006 * Math.sin((t * TAU) / 29 + 1.7);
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
      if (!fixedTime && offset == null && now - lastRender > 60000) { lastRender = now; render(); } // the sky turns 0.25° a minute
      drawNear(now / 1000);
      if (weather !== "clear") drawWeather(now / 1000);
      motion(now / 1000);
    }

    if (!fixedTime && choice.mod != null) offset = toOffset(choice.mod);
    layout();
    drawNear(0);
    if (hero) setOffset(offset);
    if (stage) {
      const hourIn = $("#stage-hour"), dayIn = $("#stage-day"), nowB = $("#stage-now"), when = $("#stage-when");
      const fmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", ...(place.tz ? { timeZone: place.tz } : {}) });
      const base = () => fixedTime || new Date();
      const sync = () => {
        const at = moment().date;
        hourIn.value = String(minuteOfDay(at)); dayIn.value = String(Math.round(((offset || 0) - toOffset(minuteOfDay(at))) / 1440));
        when.textContent = offset == null ? `Now · ${fmt.format(at)}` : fmt.format(at);
        hourIn.setAttribute("aria-valuetext", clock(at)); dayIn.setAttribute("aria-valuetext", fmt.format(at));
        nowB.disabled = offset == null;
      };
      let lastQ = 0;
      const apply = (q) => {
        if (q && performance.now() - lastQ < 80) return;
        lastQ = performance.now();
        setOffset(toOffset(+hourIn.value) + +dayIn.value * 1440, q); sync();
      };
      for (const inp of [hourIn, dayIn]) { inp.addEventListener("input", () => apply(true)); inp.addEventListener("change", () => apply(false)); inp.disabled = false; }
      nowB.addEventListener("click", () => { setOffset(null); sync(); });
      $$("[data-stage-at]").forEach((b) => b.addEventListener("click", () => {
        const [days, mod] = b.dataset.stageAt.split(" ").map(Number);
        const tonight = atMinuteOfDay(base(), mod), shift = Math.round((tonight - base()) / 6e4);
        setOffset(shift + days * 1440); sync();
      }));
      sync();
    }
    // the hour changes the whole palette: the theme flips data-phase, the sky follows
    const mo = new MutationObserver(() => { if (isDay() !== day) { render(); drawNear(performance.now() / 1000); } });
    mo.observe(root, { attributes: true, attributeFilter: ["data-phase"] });
    signal.addEventListener("abort", () => { mo.disconnect(); running = false; });
    let rz;
    addEventListener("resize", () => {
      clearTimeout(rz);
      rz = setTimeout(() => { if (far.clientWidth !== W || Math.abs(far.clientHeight - H) > 80) { layout(); drawNear(performance.now() / 1000); } }, 250);
    }, { signal });
    if (reduceMotion) return;
    let onScreen = true;
    const sync = () => {
      const go = onScreen && !document.hidden && !signal.aborted;
      if (go && !running) { running = true; requestAnimationFrame(frame); } else if (!go) running = false;
    };
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
    io.observe(host);
    signal.addEventListener("abort", () => io.disconnect());
    document.addEventListener("visibilitychange", sync, { signal });
  }
})();
