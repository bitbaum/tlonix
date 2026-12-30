// The sky above the visitor, now: sun, moon, the five bright planets, the catalogue's stars, all 88 constellations, the
// Milky Way and, among them, now and then a molecule. It mounts on every <div class="sky" data-sky="hero|band|stage">.
// The place is chosen by the visitor or guessed from the time zone (astro.js); the browser is asked only on "Use my location". Only its 0.1-degree cell leaves the page,
// to this site's own /api/weather; nothing goes to anyone else.

// One plain line for each figure, shown on the sky page when it is pointed at.
const LORE = {
  Orion: t("The hunter. Betelgeuse, a red supergiant, is his shoulder; the three belt stars point to Sirius."),
  Taurus: t("The bull. Aldebaran is its red eye; the Pleiades ride on its back."),
  Pleiades: t("The Seven Sisters: a young cluster about 440 light-years away, seen by eye as a small misty dipper."),
  Gemini: t("The twins, Castor and Pollux, side by side in the winter sky."),
  "Canis Major": t("The great dog. Sirius, its brightest star, is the brightest star of the night sky."),
  "Canis Minor": t("The little dog: little more than Procyon and one companion."),
  Auriga: t("The charioteer, a pentagon around Capella, the sixth-brightest star."),
  Perseus: t("The hero who carries the head of Medusa; Algol, the demon star, dims every 2.9 days."),
  Cassiopeia: t("The queen on her throne: a W that circles the pole."),
  "Ursa Major": t("The great bear. Its seven brightest stars are the Plough, or the Big Dipper."),
  "Ursa Minor": t("The little bear. Polaris, at the end of its tail, stands almost exactly over the North Pole."),
  Leo: t("The lion. Regulus is its heart; the sickle above it is its mane."),
  "Boötes": t("The herdsman, driving the bears round the pole. Arcturus is the brightest star north of the equator."),
  Virgo: t("The maiden, holding Spica, an ear of wheat."),
  Hercules: t("The hero kneeling, with a great globular cluster of hundreds of thousands of stars in his side."),
  Lyra: t("The lyre of Orpheus. Vega, one of the brightest stars, was the pole star about 14,000 years ago and will be again in about 12,000 years."),
  Cygnus: t("The swan flying down the Milky Way; Deneb, its tail, is one of the most luminous stars known."),
  Aquila: t("The eagle. Altair, its bright eye, turns once every nine hours."),
  Scorpius: t("The scorpion, with the red supergiant Antares at its heart."),
  Sagittarius: t("The archer. Past its teapot lies the centre of our galaxy."),
  Pegasus: t("The winged horse, a great square of autumn."),
  Andromeda: t("The chained princess. A faint smudge near her is the Andromeda galaxy, 2.5 million light-years away."),
  Crux: t("The Southern Cross, smallest of all constellations; its long arm points towards the south pole."),
  Centaurus: t("The centaur. Its foot, Alpha Centauri, is the nearest star system to the Sun."),
  Carina: t("The keel of the ship Argo. Canopus is the second-brightest star of the night."),
  Eridanus: t("The river, winding from Orion's foot to Achernar far in the south."),
  "Piscis Austrinus": t("The southern fish, drinking the water poured by Aquarius. Fomalhaut is its mouth."),
  Mercury: t("The innermost planet. It never strays more than 28° from the Sun, so it is seen only low in twilight."),
  Venus: t("The brightest thing in the sky after the Sun and the Moon: a planet wrapped in cloud, the morning or evening star."),
  Mars: t("The red planet. Every two years or so the Earth overtakes it, and it shines brightest."),
  Jupiter: t("The largest planet. It takes twelve years to go round the Sun, so it moves one constellation of the zodiac a year."),
  Saturn: t("The ringed planet, the farthest the eye can see. It takes twenty-nine years to go round the Sun."),
};

// The figures (all 88 constellations and the Pleiades) are FIGURES in js/sky-data.js; the stars, the Bright Star Catalogue
// in data/stars.bin, loaded once the first sky is drawn.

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
  function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let z = Math.imul(a ^ (a >>> 15), 1 | a); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; }; }
  const PERM = new Uint8Array(512); { const r = mulberry32(1993); const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
  const fade = (x) => x * x * (3 - 2 * x);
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

  // ---- background stars: the Yale Bright Star Catalogue, every star to about magnitude 6.5 (9,096), brightest first.
  // Seven bytes a star (tools/sky/build-sky-data.py): RA and Dec (J2000) as 16 bits, V magnitude and B-V in tenths and
  // fortieths, and a flag for the stars the figures draw themselves. Loaded once, after the first sky is up.
  let field = [], fieldWait = null;
  const bvColour = (bv) => bv < 0 ? [196, 212, 255] : bv < 0.3 ? [228, 236, 255] : bv < 0.6 ? [248, 246, 240] : bv < 1.0 ? [255, 236, 210] : bv < 1.4 ? [255, 218, 182] : [255, 200, 160];
  function loadField(then) {
    fieldWait ||= fetch(new URL("data/stars.bin", document.baseURI)).then((r) => (r.ok ? r.arrayBuffer() : null)).then((buf) => {
      if (!buf) return;
      const dv = new DataView(buf), out = [];
      for (let o = 0; o + 7 <= buf.byteLength; o += 7) {
        if (dv.getUint8(o + 6) & 1) continue; // drawn by its figure
        const ra = (dv.getUint16(o, true) / 65536) * 360, dec = (dv.getInt16(o + 2, true) / 32767) * 90, mag = dv.getInt8(o + 4) / 10, b8 = dv.getInt8(o + 5);
        out.push({ v: eqVec(ra, dec), mag, c: bvColour(b8 === 127 ? 0.6 : b8 / 40) });
      }
      field = out;
    }).catch(() => {});
    fieldWait.then(then);
  }
  // The Milky Way's grain: points scattered in the band to read as its unresolved stars. Illustrative, not a catalogue;
  // fainter than any catalogued star (docs/sky-spec.md).
  const dust = [];
  {
    const r = mulberry32(2009);
    const gauss = () => (r() + r() + r() + r() - 2) * 0.866;
    for (let i = 0; i < 16000; i++) {
      let l; do { l = (r() * 2 - 1) * Math.PI; } while (r() > 0.35 + 0.65 * Math.exp(-((l / 1.1) ** 2)));
      const b = gauss() * (0.06 + 0.06 * Math.exp(-((l / 0.6) ** 2)));
      dust.push({ v: mulT(EG, [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]), a: 0.03 + 0.08 * r() ** 3, s: 0.55, c: r() < 0.12 ? [255, 221, 186] : [236, 240, 255] });
    }
  }
  const catalog = FIGURES.map((f) => ({ ...f, v: f.s.map(([ra, dec, mag, bv]) => ({ v: eqVec(ra, dec), mag, c: bvColour(bv) })) }));

  // equatorial unit vector → local horizontal (east, north, up)
  function toHor(v, m) {
    if (m.P) v = matVec(m.P, v); // J2000 to the equinox of date
    const lstR = m.lst * D2R, c = Math.cos(lstR), s = Math.sin(lstR);
    const xh = v[0] * c + v[1] * s, yh = v[0] * s - v[1] * c, z = v[2]; // hour-angle frame: x to the meridian, y to the west
    const sl = Math.sin(m.lat), cl = Math.cos(m.lat);
    return [-yh, -xh * sl + z * cl, xh * cl + z * sl];
  }
  function horToEq(e, n, u, m) {
    const sl = Math.sin(m.lat), cl = Math.cos(m.lat);
    const xh = -n * sl + u * cl, z = n * cl + u * sl, yh = -e;
    const lstR = m.lst * D2R, c = Math.cos(lstR), s = Math.sin(lstR), v = [xh * c + yh * s, xh * s - yh * c, z];
    return m.P ? matTVec(m.P, v) : v;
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

  // Can the sky be seen at this point of the window? Not through words, controls, pictures or anything with a background.
  const OPAQUE = "p, h1, h2, h3, h4, h5, h6, li, dt, dd, a, button, summary, input, select, textarea, label, img, svg, video, pre, code, table, blockquote, figure, kbd, .dock, .mpill, .mlib, .top, .menu, .wbar";
  function skyShowsAt(x, y) {
    if (x < 2 || y < 2 || x > innerWidth - 2 || y > innerHeight - 2) return false;
    const topBar = document.querySelector("body > .top");
    if (topBar) {
      const tr = topBar.getBoundingClientRect();
      const topClear = Math.max(tr.bottom, topBar.offsetHeight || tr.height || 72) + 12;
      if (y < topClear) return false;
    }
    const hits = document.elementsFromPoint(x, y).filter((e) => !e.classList?.contains("sky-label"));
    const hit = hits[0];
    if (!hit || hits.some((e) => e.closest(OPAQUE))) return false;
    if ([...hit.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
    for (let n = hit; n && n !== document.body; n = n.parentElement) {
      if (n.querySelector(":scope > .sky")) return true;
      const s = getComputedStyle(n);
      if (s.backgroundImage !== "none" || !/rgba\(.*,\s*0\)|transparent/.test(s.backgroundColor) || s.backdropFilter !== "none") return false;
    }
    return false;
  }
  // one name at a time, on a layer above the page; it goes when the page moves
  function skyLabel() {
    let l = document.querySelector("body > .sky-label");
    if (!l) {
      l = document.createElement("div"); l.className = "sky-label"; l.setAttribute("aria-hidden", "true"); document.body.append(l);
      addEventListener("scroll", () => l.classList.remove("on"), { passive: true });
    }
    return l;
  }
  function placeLabel(text, ax, ay, r) {
    if (document.documentElement.classList.contains("in-world")) {
      document.querySelector("body > .sky-label")?.classList.remove("on");
      return false;
    }
    const l = skyLabel();
    l.textContent = text;
    const w = l.offsetWidth, h = l.offsetHeight, g = 12;
    if (!w || !h) { l.classList.remove("on"); return false; }
    for (const [dx, dy] of [[0, -(r + g + h / 2)], [0, r + g + h / 2], [r + g + w / 2, 0], [-(r + g + w / 2), 0]]) {
      const cx = ax + dx, cy = ay + dy;
      const pts = [[cx, cy], [cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx - w / 2, cy + h / 2], [cx + w / 2, cy + h / 2], [cx - w / 4, cy], [cx + w / 4, cy]];
      if (pts.every(([x, y]) => skyShowsAt(x, y))) { l.style.left = `${cx}px`; l.style.top = `${cy}px`; l.classList.add("on"); return true; }
    }
    l.classList.remove("on");
    return false;
  }

  function mount(el, salt, { signal, fixedTime, choice }) {
    const hero = el.dataset.sky === "hero", stage = el.dataset.sky === "stage", rich = hero || stage, host = el.parentElement;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="sky-layer"><canvas></canvas></div><div class="sky-layer sky-near"><canvas></canvas></div>' +
      '<div class="sky-moon"><canvas></canvas></div><div class="sky-wx"><canvas></canvas></div>' + (rich ? '<div class="sky-scrim"></div>' : "") + (stage ? '<div class="sky-lore" aria-live="polite"></div>' : "");
    const [farLayer, nearLayer] = el.querySelectorAll(".sky-layer");
    const far = farLayer.firstChild, near = nearLayer.firstChild, moonBox = el.querySelector(".sky-moon"), moonCv = moonBox.firstChild;
    const fctx = far.getContext("2d", { alpha: false }), nctx = near.getContext("2d");
    const wxCv = el.querySelector(".sky-wx canvas"), wctx = wxCv.getContext("2d");
    const lore = stage ? el.querySelector(".sky-lore") : null;
    const timeOut = hero && $("#sky-time-out"), nowBtn = hero && $("#sky-now"), hand = hero && $(".dial .hand"), realNote = hero && $("#sky-real");
    // offset: minutes ahead of now (or of ?at=) that the visitor has dragged the sky to; null follows the clock.
    // quick: a cheaper sky while the dial turns, the full one when it is let go.
    let offset = null, quick = false, W = 0, H = 0, dpr = 1, cam = null, S = null, day = isDay(), acc = accent();
    // while time moves (the dial turned, or a minute passed) the camera holds its view and leaves it only when it must
    let lastView = null, steady = false;

    function moment() {
      const base = fixedTime || new Date(), date = offset == null ? base : new Date(+base + offset * 6e4);
      const J = jd(date), lst = norm360(gmst(J) + place.lon), lat = place.lat * D2R, P = precession(J);
      const back = (b) => { const v = matTVec(P, eqVec(b.ra, b.dec)); return { ...b, ra: Math.atan2(v[1], v[0]) * R2D, dec: Math.asin(v[2]) * R2D }; };
      return { date, J, lst, lat, P, sun: back(sunRaDec(J)), moon: back(moonTopo(J, place.lat, lst)), planets: planets(J).map(back) };
    }
    function tonightOffset() { // minutes until the sky is fully dark: 22:00 local, or none if it already is
      const d = fixedTime || new Date(), t = new Date(d); t.setHours(22, 0, 0, 0);
      const h = minutesOfDay(d) / 60;
      return h >= 22 || h < 4 ? 0 : Math.round((t - d) / 6e4);
    }

    // What covers this sky, in its own pixels, read from the page itself: its words and controls, and the fixed
    // chrome over it (the header, the music bar). The Moon is never put under any of them.
    function wordBoxes() {
      const fr = far.getBoundingClientRect();
      const els = [...host.querySelectorAll("h1, .lede, .how, .eyebrow, .stage-ctl, .stage-foot, .cta, .wintro, .hero-line, .hero-sub, .hero-world, .dock")];
      if (!rich) els.push(...host.querySelectorAll("p, .btn, .paper-actions, canvas.fig, canvas.bio, .art:not(.sky), .rr-hero"));
      els.push(...document.querySelectorAll("body > .top .wrap, body > .mpill:not([hidden])"));
      return els.filter((e) => e.offsetParent || getComputedStyle(e).position === "fixed").map((e) => {
        const r = e.getBoundingClientRect();
        return { x0: r.left - fr.left, y0: r.top - fr.top, x1: r.right - fr.left, y1: r.bottom - fr.top };
      }).filter((b) => b.x1 > b.x0 && b.y1 > b.y0);
    }
    // The part of the canvas a visitor sees on arrival: the sky's own box, within the first screen.
    function visibleBox() {
      const fr = far.getBoundingClientRect(), er = el.getBoundingClientRect();
      const y1 = rich ? Math.min(er.bottom, innerHeight - scrollY) : er.bottom; // a page's first sky is seen on its first screen
      return { x0: Math.max(er.left, 0) - fr.left, x1: Math.min(er.right, innerWidth) - fr.left, y0: er.top - fr.top, y1: y1 - fr.top };
    }
    const moonSize = () => Math.round(Math.max(44, Math.min(96, Math.min(W, H) * 0.075)));

    // Where to look: the richest stretch of Milky Way above the horizon, kept clear of the words.
    // The Moon comes first: whenever it is above the horizon, the view is turned and tilted until its disk is in the
    // visible frame and clear of everything that covers the sky. Only then does the Milky Way decide.
    function chooseView(m) {
      const boxes = wordBoxes(), vis = visibleBox(), moonR = moonSize() / 2 + Math.max(18, Math.min(W, H) * 0.04);
      const under = (q, r) => boxes.some((b) => q.x + r > b.x0 && q.x - r < b.x1 && q.y + r > b.y0 && q.y - r < b.y1);
      const framed = (q, r) => q.x - r > vis.x0 && q.x + r < vis.x1 && q.y - r > vis.y0 && q.y + r < vis.y1;
      const pts = [];
      for (let l = -180; l < 180; l += 5) {
        const L = l * D2R, w = 0.3 + Math.exp(-((L / 1.1) ** 2)) + 0.3 * Math.exp(-(((L - 1.4) / 0.4) ** 2));
        pts.push({ h: toHor(mulT(EG, [Math.cos(L), Math.sin(L), 0]), m), w });
      }
      const moonH = toHor(eqVec(m.moon.ra, m.moon.dec), m);
      // the words sit lower left on a wide frame, and fill the lower part of a tall one
      const portrait = H > W, clearOf = (q) => (portrait ? q.y < H * 0.4 : q.x > W * 0.5 || q.y < H * 0.3);
      let best = null;
      const moonUp = moonH[2] > 0.005, base = cam.alt / D2R;
      // tilts every 6 degrees; down to 40 below the horizon, so a low Moon can rise above words that fill the lower screen
      const alts = moonUp ? [base, ...Array.from({ length: 19 }, (_, i) => 72 - i * 6)].filter((x) => x >= -40 && x <= 72) : [base];
      for (const alt of alts) for (let a = 0; a < 360; a += 10) {
        const c = { ...camera(a * D2R, alt * D2R), cx: cam.cx, cy: cam.cy, k: cam.k };
        let score = -0.04 * Math.abs(alt - base);
        if (steady && lastView) {
          const turn = Math.abs(((a - lastView.az / D2R + 540) % 360) - 180);
          score -= 0.08 * turn + 0.08 * Math.abs(alt - lastView.alt / D2R);
        }
        for (const p of pts) {
          if (p.h[2] < 0.12) continue;
          const q = project(p.h, c);
          if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
          score += p.w * (clearOf(q) ? 1 : 0.45) * Math.min(1, p.h[2] * 3);
        }
        if (moonUp) {
          const q = project(moonH, c);
          if (q && framed(q, moonR * 0.6) && !under(q, moonR)) score += 1000 + (framed(q, moonR * 2) ? 2 : 0);
          else if (q && q.x > -moonR && q.x < W + moonR && q.y > -moonR && q.y < H + moonR && under(q, moonR)) score -= 1000;
        }
        if (!best || score > best.score) best = { score, az: a * D2R, alt: alt * D2R };
      }
      return best;
    }

    function layout() {
      dpr = Math.min(devicePixelRatio || 1, 1.75);
      W = far.clientWidth; H = far.clientHeight;
      if (!W || !H) return; // hidden, or being printed: nothing to draw into
      for (const cv of [far, near, wxCv]) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const portrait = H > W;
      cam = { alt: (portrait ? 42 : 34) * D2R, cx: W * 0.5, cy: H * (portrait ? 0.5 : 0.56), k: Math.max(W, H) * (portrait ? 0.62 : 0.5) };
      render();
    }

    function render() {
      if (!W || !H) return; // on a page that shows it later: layout() draws it then
      S = moment();
      day = isDay(); acc = accent(); S.ground = ground();
      const view = chooseView(S);
      lastView = view;
      Object.assign(cam, camera(view.az, view.alt));
      const sunH = toHor(eqVec(S.sun.ra, S.sun.dec), S);
      S.sunAlt = Math.asin(sunH[2]) * R2D; S.sunH = sunH;
      S.dark = Math.min(1, Math.max(0, (-S.sunAlt - 2) / 14)); // 0 by day, 1 in full night
      S.dim = day ? 0.6 : 0.45 + 0.55 * S.dark; // by day and at twilight the figures stay, as a chart
      if (day) paintDay(); else paintNight();
      paintStars();
      placeFigures();
      paintMoon();
      taken = null; visitors?.moved();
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

    // how far a star of this magnitude has come out in the twilight, 0 to 1: the brightest first
    const starOn = (mag) => smooth(SKY.stars.appear(mag), SKY.stars.appear(mag) + SKY.stars.fade, S.dark);
    // the catalogue's stars and the Milky Way's grain, fixed to the sky; only by night
    function paintStars() {
      const c = fctx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!field.length) loadField(() => { if (!signal.aborted && W) render(); });
      for (const [list, every] of [[dust, (rich ? 1 : 2) * (quick ? 4 : 1)], [field, quick ? 3 : 1]]) {
        for (let i = 0; i < list.length; i += every) {
          const s = list[i], star = s.mag != null;
          if (day) continue;
          const on = star ? starOn(s.mag) : smooth(1 - s.a * 1.25, 1.1 - s.a * 1.25, S.dark);
          if (on <= 0) continue;
          const h = toHor(s.v, S); if (h[2] < 0) continue;
          const q = project(h, cam); if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
          const a = (star ? SKY.stars.alpha(s.mag) : s.a) * S.dim * Math.min(1, h[2] * 6) * on;
          if (a < 0.02) continue;
          c.fillStyle = `rgba(${s.c[0]},${s.c[1]},${s.c[2]},${a})`;
          if (star && s.mag < SKY.stars.pointFrom) { c.beginPath(); c.arc(q.x, q.y, SKY.stars.radius(s.mag), 0, TAU); c.fill(); }
          else { const px = Math.max(1, Math.round(dpr * (star ? 1 : s.s))) / dpr; c.fillRect(Math.round(q.x * dpr) / dpr, Math.round(q.y * dpr) / dpr, px, px); } // whole device pixels: a faint star stays a point
        }
      }
    }

    // ---------------------------------------------------------------- the near layer: figures, bright stars, molecules
    let figs = [], twinklers = [], wanderers = [], hotName = null;
    const PLANET_RGB = { Mercury: [236, 226, 214], Venus: [255, 250, 236], Mars: [255, 176, 140], Jupiter: [252, 240, 220], Saturn: [244, 226, 184] };
    function placeFigures() {
      figs = [];
      for (const f of catalog) {
        const pts = f.v.map(({ v, mag, c }) => { const h = toHor(v, S); if (h[2] < 0.01) return null; const q = project(h, cam); return q && { ...q, mag, c, alt: h[2] }; });
        const on = pts.filter((p) => p && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40);
        if (!on.length) continue;
        figs.push({ n: f.n, pts, l: f.l, cx: on.reduce((a, p) => a + p.x, 0) / on.length, cy: on.reduce((a, p) => a + p.y, 0) / on.length });
      }
      const r = mulberry32(42);
      twinklers = figs.flatMap((f) => f.pts.filter(Boolean).map((p) => ({ ...p, fig: f.n }))).map((p) => ({ ...p, ph: r() * TAU, sp: 0.6 + r() * 1.4 }));
      // the planets: steady points (a disc does not twinkle), as bright as they are
      wanderers = [];
      for (const pl of S.planets) {
        const h = toHor(eqVec(pl.ra, pl.dec), S); if (h[2] < 0.01) continue;
        const q = project(h, cam); if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
        wanderers.push({ ...q, n: pl.name, mag: pl.mag, alt: h[2] });
      }
    }

    // Now and then one of the molecules stands in a gap between the figures, as a constellation of its own (molecules.js).
    // It is pinned to the stars there, so it goes where they go.
    let taken = null, wordsAt = 0, wordsSeen = [];
    // what no molecule may touch: the figures with their lines, the planets and the Moon, as [x, y, radius]
    const takenPlaces = () => {
      if (taken) return taken;
      taken = [...twinklers, ...wanderers].map((p) => [p.x, p.y, 4]);
      for (const f of figs) for (const [ia, ib] of f.l) {
        const a = f.pts[ia], b = f.pts[ib];
        if (!a || !b) continue;
        const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 12);
        for (let i = 1; i < n; i++) taken.push([a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, 0]);
      }
      if (S.moonAt) taken.push([S.moonAt.x, S.moonAt.y, S.moonAt.r + 24]);
      return taken;
    };
    const words = () => { const t = performance.now(); if (t - wordsAt > 1000 || !wordsAt) { wordsAt = t; wordsSeen = wordBoxes(); } return wordsSeen; };
    // the direction (J2000) seen at this point of the frame: project() backwards
    const lookingAt = (x, y) => {
      const X = (x - cam.cx) / cam.k, Y = -(y - cam.cy) / cam.k, r2 = X * X + Y * Y, d = 4 + r2, q = [(4 * X) / d, (4 * Y) / d, (4 - r2) / d];
      const [e, n, u] = [0, 1, 2].map((i) => q[0] * cam.r[i] + q[1] * cam.u[i] + q[2] * cam.f[i]);
      return { v: horToEq(e, n, u, S), up: u };
    };
    let visitors = null;
    const startVisitors = () => {
      if (visitors || !W || typeof moleculeGuest !== "function") return;
      visitors = moleculeGuest({
        salt,
        frame: () => {
          const vis = visibleBox(), [least, most] = SKY.mol.unit;
          return { x0: vis.x0 + 24, x1: vis.x1 - 24, y0: vis.y0 + 76, y1: vis.y0 + (vis.y1 - vis.y0) * (rich ? 0.8 : 0.72), unit: Math.max(least, Math.min(most, Math.min(W, H) * 0.036)) };
        },
        free: (points, least = SKY.mol.clear) => {
          let room = Infinity;
          for (const [px, py] of points) {
            for (const [x, y, r] of takenPlaces()) { const d = Math.hypot(x - px, y - py) - r; if (d < room) room = d; }
            for (const b of words()) { const d = Math.hypot(Math.max(b.x0 - px, 0, px - b.x1), Math.max(b.y0 - py, 0, py - b.y1)); if (d < room) room = d; }
            if (room < least) return -1;
          }
          return room;
        },
        pin: (x, y) => { const c = lookingAt(x, y), n = lookingAt(x, y - 20); return c.up > 0.08 ? { c: c.v, n: n.v } : null; },
        find: (p) => {
          const h = toHor(p.c, S), c = h[2] > 0.03 && project(h, cam), n = c && project(toHor(p.n, S), cam);
          return c && n ? { x: c.x, y: c.y, angle: Math.atan2(c.x - n.x, c.y - n.y) } : null;
        },
      });
      signal.addEventListener("abort", () => visitors.stop());
    };
    const mols = () => visitors?.live || [];

    const born = performance.now();
    function drawNear(t) {
      if (!S) return;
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
        const on = day ? 1 : starOn(s.mag); // twilight: the bright ones first
        if (on <= 0) continue;
        const base = SKY.stars.alpha(s.mag) * S.dim * Math.min(1, s.alt * 5) * on;
        const rad = SKY.stars.radius(s.mag);
        if (day) { c.fillStyle = rgba(INK, 0.7 * base); c.beginPath(); c.arc(s.x, s.y, rad * 0.85, 0, TAU); c.fill(); continue; }
        const tw = SKY.stars.twinkle(s.alt); // scintillation: more air, more shimmer
        const a = base * (reduceMotion ? 0.9 : 1 - tw + tw * Math.sin(t * s.sp + s.ph) * Math.sin(t * s.sp * 0.37 + s.ph * 2));
        if (s.mag < SKY.stars.haloBelowMag) { const R = rad * SKY.stars.haloRadius, col = s.c || [242, 245, 255], g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, R); g.addColorStop(0, rgba(col, SKY.stars.haloAlpha * a)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.fillRect(s.x - R, s.y - R, R * 2, R * 2); }
        c.fillStyle = rgba(s.c || [242, 245, 255], a); c.beginPath(); c.arc(s.x, s.y, rad, 0, TAU); c.fill();
      }
      for (const p of wanderers) {
        const on = day ? 1 : starOn(p.mag);
        if (p.mag > 3.5 || on <= 0) continue;
        const base = Math.min(1, SKY.stars.alpha(p.mag) * 1.1) * S.dim * Math.min(1, p.alt * 5) * on, rad = Math.min(3, SKY.stars.radius(p.mag) * 1.15); // steady: a planet's disc does not twinkle
        if (day) { if (p.n === hotName || p.mag < -3) { c.fillStyle = rgba(INK, 0.7 * base); c.beginPath(); c.arc(p.x, p.y, rad * 0.85, 0, TAU); c.fill(); } continue; }
        if (p.mag < 1) { const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 5); g.addColorStop(0, rgba(PLANET_RGB[p.n], 0.25 * base)); g.addColorStop(1, rgba(PLANET_RGB[p.n], 0)); c.fillStyle = g; c.fillRect(p.x - rad * 5, p.y - rad * 5, rad * 10, rad * 10); }
        c.fillStyle = rgba(PLANET_RGB[p.n], base); c.beginPath(); c.arc(p.x, p.y, rad, 0, TAU); c.fill();
      }
      // drawn as the figures are: their line alpha, their stars' brightness; by day only when pointed at
      startVisitors();
      if (visitors) {
        visitors.step();
        const lineA = (day ? SKY.lines.dayAlpha : SKY.lines.nightAlpha * smooth(SKY.dusk.starsFrom, SKY.dusk.starsFull, S.dark)) * draw;
        const starA = day ? 0 : S.dim * starOn(2.3) * draw;
        visitors.paint(c, { lineA, starA, hotLine: (day ? SKY.lines.hotDay : SKY.lines.hotNight) * draw, line: day ? INK : lineCol, star: day ? INK : SKY.stars.colour, hot: hotName });
      }
      c.globalAlpha = 1;
    }

    // ---------------------------------------------------------------- the moon: our painted face (img/moon.webp), lit for its phase
    let moonAlb = null, moonAlbSz = 0;
    function albedoAt(sz) {
      if (!moonTex.complete || !moonTex.naturalWidth) return null;
      if (moonAlbSz === sz) return moonAlb;
      const tex = document.createElement("canvas"); tex.width = tex.height = sz;
      const tc = tex.getContext("2d"); tc.drawImage(moonTex, 0, 0, sz, sz);
      moonAlb = tc.getImageData(0, 0, sz, sz).data; moonAlbSz = sz;
      return moonAlb;
    }
    function paintMoon() {
      const mh = toHor(eqVec(S.moon.ra, S.moon.dec), S);
      const q = mh[2] > 0.03 ? project(mh, cam) : null;
      const sv = eqVec(S.sun.ra, S.sun.dec), mv = eqVec(S.moon.ra, S.moon.dec);
      const elong = Math.acos(Math.max(-1, Math.min(1, mv.reduce((a, x, i) => a + x * sv[i], 0))));
      const frac = (1 - Math.cos(elong)) / 2;
      S.moonInfo = { frac, waxing: norm360(S.moon.ra - S.sun.ra) < 180, up: mh[2] > 0, inView: !!(q && mh[2] > 0.005 && (() => { const v = visibleBox(), r = moonSize() * 0.3; return q.x - r > v.x0 && q.x + r < v.x1 && q.y - r > v.y0 && q.y + r < v.y1; })()) };
      S.moonAt = null;
      const D0 = moonSize(), clear = !wordBoxes().some((b) => q && q.x + D0 / 2 + 12 > b.x0 && q.x - D0 / 2 - 12 < b.x1 && q.y + D0 / 2 + 12 > b.y0 && q.y - D0 / 2 - 12 < b.y1);
      // a band's sky by day shows no Moon: pale on a pale sky it reads as a smudge, not a Moon. The home and sky pages
      // keep theirs by day only where it reads as one: higher than 10°, clear of the haze where the sky meets the page
      const faint = day && mh[2] < 0.17;
      if (!S.moonInfo.inView || faint || (!rich && (day || !clear))) { moonBox.style.display = "none"; return; }
      moonBox.style.display = "";
      // the direction of the sun on screen, seen from the moon
      const tv = mv.map((x, i) => x + (sv[i] - x * Math.cos(elong)) * 0.02), qt = project(toHor(tv, S), cam);
      let dx = qt ? qt.x - q.x : 1, dy = qt ? qt.y - q.y : 0; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      const D = moonSize(), box = D * 4;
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
    const clock = (d) => { try { return d.toLocaleTimeString([document.documentElement.lang || "en"], { hour: "2-digit", minute: "2-digit", timeZone: place.tz }); } catch { return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } };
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
        const hm = (m) => clock(atMinuteOfDay(fixedTime || new Date(), m));
        sun.textContent = t("Sunrise {rise} · sunset {set}, where you are", { rise: hm(rise), set: hm(set) });
      } else { $(".bd-sun", big).style.display = "none"; sun.textContent = ""; }
    }
    const PHASE_SAY = { dawn: t("dawn"), day: t("day"), dusk: t("dusk"), night: t("night") }; // what the dial calls the hour
    function setOffset(min, isQuick) {
      offset = min; quick = !!isQuick;
      const at = moment().date, phase = phaseAt(at, place).phase;
      if (root.dataset.phase !== phase) root.dataset.phase = phase;
      steady = true; render(); steady = false; drawNear(performance.now() / 1000);
      if (!isQuick && hero && !fixedTime) saveSkyChoice({ mod: offset == null ? null : minuteOfDay(at) });
      if (!hero) return;
      const mod = minuteOfDay(at), deg = (mod / 1440) * 360 + 180;
      if (timeOut) timeOut.textContent = clock(at);
      if (hand) hand.style.transform = `rotate(${deg}deg)`;
      if (nowBtn) nowBtn.hidden = offset == null || !!fixedTime;
      if (realNote) $(".sky-when", realNote).textContent = offset == null ? t("now") : t("at {time}", { time: clock(at) });
      if (big) {
        big.setAttribute("aria-valuenow", String(mod));
        big.setAttribute("aria-valuetext", offset == null ? t("now, {time}", { time: clock(at) }) : `${clock(at)}, ${PHASE_SAY[phase] || phase}`);
        $(".bd-hand", big).style.transform = $(".bd-knob", big).style.transform = `rotate(${deg - 180}deg)`;
        $(".bd-time", big).textContent = clock(at);
        $(".bd-phase", big).textContent = offset == null ? t("now") : PHASE_SAY[phase] || phase;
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
          // the texture is drawn twice side by side as it drifts, so it wraps: column cw is column 0 again.
          // Two noises a period apart, crossfaded and rescaled so the blend keeps the contrast of either.
          const u = i / cw, nA = fbm(i / 26, j / 15, 7.3, 5), nB = fbm((i - cw) / 26, j / 15, 7.3, 5);
          const n = (nA * (1 - u) + nB * u - 0.5) / Math.hypot(1 - u, u) + 0.5, a = smooth(1 - cover - 0.08, 1 - cover + 0.3, n);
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
    const WX_SAY = { clear: t("clear"), thin: t("light cloud"), cloudy: t("cloud"), rain: t("rain"), snow: t("snow"), fog: t("fog") };
    const wxBtn = hero ? $("#sky-wx") : null, wxMenu = hero ? $("#wx-menu") : null, wxBack = hero ? $("#sky-wx-real") : null;
    let picked = choice.wx || null, real = null;
    const fallback = () => el.dataset.mood || "clear";
    function syncWx() {
      if (!wxBtn || !wxMenu) return;
      wxBtn.dataset.now = weather;
      $$("[data-wx]", wxMenu).forEach((x) => x.setAttribute("aria-checked", String(picked ? x.dataset.wx === picked : x.dataset.wx === "real")));
      $(".wx-real-now", wxMenu).textContent = real ? ` · ${WX_SAY[real]}` : "";
      $(".sr", wxBtn).textContent = picked ? t("Weather: {w}, chosen", { w: WX_SAY[picked] }) : real ? t("Weather: the real sky, {w}", { w: WX_SAY[real] }) : t("Weather: the real sky");
      if (wxBack) wxBack.hidden = !picked;
      wxBtn.classList.toggle("chosen", !!picked); // a chosen weather marks its button; the menu's first line goes back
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
    // Only where the sky can be seen: never through words or a card. The name is set on a layer above the page,
    // in the first free place around the figure (above, below, right, left); with no free place, no name.
    let nameTimer;
    const nameAt = (e) => {
      if (el.dataset.wx !== "clear" && el.dataset.wx !== "thin" && el.dataset.wx !== "fog") return; // behind thick clouds there is nothing to name
      const rect = near.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
      const seen = (px, py) => skyShowsAt(px + rect.left, py + rect.top);
      let best = null, bd = 100;
      if (seen(x, y)) {
        for (const f of figs) { const d = Math.hypot(f.cx - x, f.cy - y); if (d < bd && seen(f.cx, f.cy)) { bd = d; best = { n: f.n, x: f.cx, y: f.cy, r: 12 }; } }
        for (const p of wanderers) if (p.mag < 3.5 && Math.hypot(p.x - x, p.y - y) < 22) best = { n: p.n, x: p.x, y: p.y, r: 6, lore: `${LORE[p.n]} ${t("Magnitude {mag}; its place is computed for this moment.", { mag: new Intl.NumberFormat(LANG, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(p.mag) })}` };
        for (const m of mols()) if (m.a > 0.12 && Math.hypot(m.x - x, m.y - y) < m.r + 24) best = { n: m.name, x: m.x, y: m.y, r: m.r, lore: t("Not a constellation: a molecule passing through, drawn from its real structure.") };
        if (S.moonAt && Math.hypot(S.moonAt.x - x, S.moonAt.y - y) < S.moonAt.r + 16) {
          const f = S.moonInfo.frac;
          const phase = f > 0.97 ? t("full") : f < 0.03 ? t("new") : S.moonInfo.waxing ? t("waxing") : t("waning");
          best = { n: t("The Moon"), x: S.moonAt.x, y: S.moonAt.y, r: S.moonAt.r, lore: t("{lit} lit, {phase}. Its place and phase are computed for this moment; the face is our own painting.", { lit: new Intl.NumberFormat(LANG, { style: "percent" }).format(f), phase }) };
        }
        if (best && !placeLabel(best.n, best.x + rect.left, best.y + rect.top, best.r)) best = null;
      }
      if (stage && lore) {
        const fig = best && !best.lore ? figs.find((g) => g.n === best.n) : null;
        const text = !best ? "" : best.lore || LORE[best.n] || "";
        const ctl = $(".stage-ctl", host)?.getBoundingClientRect(); // its words stand above the panel, never behind it
        lore.style.bottom = ctl?.height && innerWidth >= 900 ? `${Math.round(el.getBoundingClientRect().bottom - ctl.top + 16)}px` : "";
        if (text || !best) lore.innerHTML = best ? `<b>${best.n}</b> ${text}` : lore.innerHTML;
      }
      clearTimeout(nameTimer);
      if ((best?.n ?? null) !== hotName) { hotName = best?.n ?? null; drawNear(performance.now() / 1000); }
      if (!best) skyLabel().classList.remove("on");
      nameTimer = setTimeout(() => { skyLabel().classList.remove("on"); hotName = null; drawNear(performance.now() / 1000); }, best ? 2200 : 0);
    };
    host.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") nameAt(e); });
    host.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" && !e.target.closest("a, button, input, .dock")) nameAt(e); });

    // ---------------------------------------------------------------- motion: breathing, depth, and the real turning of the sky
    let px = 0, py = 0, tx = 0, ty = 0;
    if (matchMedia("(pointer: fine)").matches) host.addEventListener("pointermove", (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; });
    function motion(t) {
      px += (tx - px) * 0.03; py += (ty - py) * 0.03;
      const sy = Math.min(Math.max(0, -host.getBoundingClientRect().top), innerHeight); // how far this sky has scrolled up out of view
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
      if (!fixedTime && offset == null && now - lastRender > 60000) { lastRender = now; steady = true; render(); steady = false; } // the sky turns 0.25° a minute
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
      const fold = $(".stage-fold", host), ctl = $(".stage-ctl", host);
      if (fold && ctl) {
        const setFold = (open) => { fold.setAttribute("aria-expanded", String(open)); host.classList.toggle("ctl-open", open); render(); drawNear(performance.now() / 1000); };
        fold.addEventListener("click", () => setFold(fold.getAttribute("aria-expanded") !== "true"), { signal });
        ctl.addEventListener("keydown", (e) => { if (e.key === "Escape" && host.classList.contains("ctl-open")) { setFold(false); fold.focus(); } }, { signal });
      }
      const fmt = new Intl.DateTimeFormat(document.documentElement.lang || "en", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", ...(place.tz ? { timeZone: place.tz } : {}) });
      const base = () => fixedTime || new Date();
      // `mod` on the clock of the day `days` away: a whole day is not always 1440 minutes (summer time), so the day is
      // stepped first and the hour found on that day's own clock
      const offsetAt = (days, mod) => Math.round((atMinuteOfDay(new Date(+base() + days * 864e5), mod) - base()) / 6e4);
      const sync = () => {
        const at = moment().date;
        hourIn.value = String(minuteOfDay(at)); dayIn.value = String(Math.round(((offset || 0) - toOffset(minuteOfDay(at))) / 1440));
        when.textContent = dayIn.hidden ? clock(at) : offset == null ? t("Now · {time}", { time: fmt.format(at) }) : fmt.format(at);
        hourIn.setAttribute("aria-valuetext", clock(at)); dayIn.setAttribute("aria-valuetext", fmt.format(at));
        nowB.disabled = offset == null;
      };
      let lastQ = 0;
      const apply = (q) => {
        if (q && performance.now() - lastQ < 80) return;
        lastQ = performance.now();
        setOffset(offsetAt(+dayIn.value, +hourIn.value), q); sync();
      };
      for (const inp of [hourIn, dayIn]) { inp.addEventListener("input", () => apply(true)); inp.addEventListener("change", () => apply(false)); inp.disabled = false; }
      nowB.addEventListener("click", () => { setOffset(null); sync(); });
      $$("[data-stage-at]").forEach((b) => b.addEventListener("click", () => {
        const [days, mod] = b.dataset.stageAt.split(" ").map(Number);
        setOffset(offsetAt(days, mod)); sync();
      }));
      sync();
    }
    // the hour changes the whole palette: the theme flips data-phase, the sky follows
    const mo = new MutationObserver(() => { if (isDay() !== day) { render(); drawNear(performance.now() / 1000); } });
    mo.observe(root, { attributes: true, attributeFilter: ["data-phase"] });
    // words that appear later (today's World on the home page) are words the Moon must stay clear of: choose again
    const shown = new MutationObserver(() => { render(); drawNear(performance.now() / 1000); });
    shown.observe(host, { attributes: true, attributeFilter: ["hidden"], subtree: true });
    signal.addEventListener("abort", () => { mo.disconnect(); shown.disconnect(); running = false; document.querySelector("body > .sky-label")?.classList.remove("on"); });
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
