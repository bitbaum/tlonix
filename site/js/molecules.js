// The molecules: real structures (molecules-data.js, generated from RDKit), drawn as constellations of their own.
// In the sky they come and go: none, one or now and then two at a time; each rises somewhere, drifts across
// for a few minutes while it turns in three dimensions about an axis that itself wanders, and fades out.
// Which one and where come from a seed that changes with the hour and the page, plus a little true chance.
// They are drawn exactly as faint as stars (SKY.mol in sky-spec.js).

// The body's and science's molecules go by their real names, in the reader's language; the others keep a proper name.
const molName = (key, m) => ({ serotonin: t("Serotonin"), oxytocin: t("Oxytocin"), caffeine: t("Caffeine"), dopamine: t("Dopamine"), anandamide: t("Anandamide"), atp: t("ATP"), c60: t("Buckminsterfullerene"), dna: t("DNA") })[key] || m.name;
const atomOf = (k) => k.match(/^[A-Z][a-z]?/)?.[0] || "C"; // an atom's id starts with its element

function mulberry(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = (s, h = 2166136261) => [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, h);

// ------------------------------------------------------------------ shapes: the 3D atoms, centred, with their radius
const molShapes = new Map();
function molShape(key) {
  if (molShapes.has(key)) return molShapes.get(key);
  const m = MOLECULES[key], ids = Object.keys(m.atoms), n = ids.length, xyz = new Float32Array(n * 3);
  let cx = 0, cy = 0, cz = 0;
  m.xyz.forEach(([x, y, z]) => { cx += x / n; cy += y / n; cz += z / n; });
  m.xyz.forEach(([x, y, z], i) => { xyz[i * 3] = x - cx; xyz[i * 3 + 1] = y - cy; xyz[i * 3 + 2] = z - cz; });
  let ext = 0;
  for (let i = 0; i < n; i++) ext = Math.max(ext, Math.hypot(xyz[i * 3], xyz[i * 3 + 1], xyz[i * 3 + 2]));
  const index = Object.fromEntries(ids.map((id, i) => [id, i]));
  const el = ids.map(atomOf);
  // carbon is a magnitude-4.2 star, other atoms magnitude 3, the heavy ones (P, S, Cl, Br) a touch brighter
  const mag = el.map((e) => (e === "C" ? 4.2 : e === "P" || e === "S" || e === "Cl" || e === "Br" ? 2.6 : 3));
  const s = { key, name: molName(key, m), n, xyz, ext, el, mag, bonds: m.bonds.map(([a, b, o]) => [index[a], index[b], o || 1]), vib: ids.map(() => [Math.random() * 6.3, Math.random() * 6.3, 1.3 + Math.random() * 1.6]) };
  molShapes.set(key, s);
  return s;
}

// ------------------------------------------------------------------ turning: an orientation that rotates about a drifting axis
function molSpin(rnd, still) {
  // a random starting orientation (uniform quaternion)
  const u1 = rnd(), u2 = rnd() * 6.2832, u3 = rnd() * 6.2832, a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  let q = [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)];
  const ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], w = [0.011 + rnd() * 0.02, 0.013 + rnd() * 0.02, 0.009 + rnd() * 0.02];
  const [p0, p1] = SKY.mol.turnSeconds, speed = (6.2832 / (p0 + rnd() * (p1 - p0))) * (rnd() < 0.5 ? -1 : 1);
  const R = new Float32Array(9);
  const toR = () => {
    const [x, y, z, s] = q;
    R.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * s), 2 * (x * z + y * s), 2 * (x * y + z * s), 1 - 2 * (x * x + z * z), 2 * (y * z - x * s), 2 * (x * z - y * s), 2 * (y * z + x * s), 1 - 2 * (x * x + y * y)]);
  };
  toR();
  return {
    R,
    step(t, dt) {
      if (still || !dt) return;
      let ax = Math.sin(t * w[0] + ph[0]), ay = Math.sin(t * w[1] + ph[1]), az = Math.cos(t * w[2] + ph[2]);
      const l = Math.hypot(ax, ay, az) || 1, h = (speed * dt) / 2, sh = Math.sin(h) / l;
      const r = [ax * sh, ay * sh, az * sh, Math.cos(h)], [x, y, z, s] = q;
      q = [r[3] * x + r[0] * s + r[1] * z - r[2] * y, r[3] * y - r[0] * z + r[1] * s + r[2] * x, r[3] * z + r[0] * y - r[1] * x + r[2] * s, r[3] * s - r[0] * x - r[1] * y - r[2] * z];
      const nq = Math.hypot(...q); q = q.map((v) => v / nq);
      toR();
    },
  };
}

// ------------------------------------------------------------------ drawing: atoms as faint stars, bonds as hairlines, depth as a little dimming
// sky: { lineA, starA } draws it as a constellation (bonds as the figures' lines, atoms as their stars); without it,
// the margins' faint style (alpha, bondA, atomA).
function paintMolecule(g, shape, R, { x, y, unit, alpha = 1, line, star, t, still, bondA = SKY.mol.bondAlpha, atomA = null, sky = null }) {
  const { n, xyz, ext, mag, vib } = shape, P = new Float32Array(n * 3), tr = SKY.mol.tremor;
  for (let i = 0; i < n; i++) {
    const a = xyz[i * 3], b = xyz[i * 3 + 1], c = xyz[i * 3 + 2];
    const X = R[0] * a + R[1] * b + R[2] * c, Y = R[3] * a + R[4] * b + R[5] * c, Z = R[6] * a + R[7] * b + R[8] * c;
    const z = Z / ext, f = unit * (1 + SKY.mol.perspective * z), [p, q, w] = vib[i];
    P[i * 3] = x + X * f + (still ? 0 : tr * Math.sin(t * w + p));
    P[i * 3 + 1] = y - Y * f + (still ? 0 : tr * Math.sin(t * w * 1.13 + q));
    P[i * 3 + 2] = z; // -1 far .. 1 near
  }
  const depth = (z) => 1 - SKY.mol.depthDim * (1 - z) / 2;
  g.lineCap = "round"; g.lineWidth = sky ? SKY.lines.width : SKY.mol.bondWidth;
  const gap = Math.min(3.8, unit * 0.22), off = Math.min(1.7, unit * 0.1);
  for (const [i, j, o] of shape.bonds) {
    const x1 = P[i * 3], y1 = P[i * 3 + 1], x2 = P[j * 3], y2 = P[j * 3 + 1], d = Math.hypot(x2 - x1, y2 - y1);
    if (d < gap * 2.2) continue; // end-on: nothing left to draw between the two stars
    const k = gap / d, nx = (-(y2 - y1) / d) * off, ny = ((x2 - x1) / d) * off;
    g.strokeStyle = `rgba(${line[0]},${line[1]},${line[2]},${(sky ? sky.lineA : bondA * alpha) * depth((P[i * 3 + 2] + P[j * 3 + 2]) / 2)})`;
    for (const s of o === 2 ? [1, -1] : [0]) {
      g.beginPath(); g.moveTo(x1 + (x2 - x1) * k + nx * s, y1 + (y2 - y1) * k + ny * s); g.lineTo(x2 - (x2 - x1) * k + nx * s, y2 - (y2 - y1) * k + ny * s); g.stroke();
    }
  }
  const tw = SKY.mol.twinkle;
  for (let i = 0; i < n; i++) {
    const [p, q, w] = vib[i], flick = still ? 0.9 : 1 - tw + tw * Math.sin(t * w * 0.8 + p) * Math.sin(t * w * 0.3 + q * 2);
    const sm = sky && SKY.mol.skyMag(shape.el[i]);
    const a = sky ? SKY.stars.alpha(sm) * sky.starA : (atomA ?? Math.min(1, SKY.mol.atomAlpha(mag[i]) * 2.2)) * alpha;
    g.fillStyle = `rgba(${star[0]},${star[1]},${star[2]},${a * flick * depth(P[i * 3 + 2])})`;
    g.beginPath(); g.arc(P[i * 3], P[i * 3 + 1], sky ? SKY.stars.radius(sm) : SKY.mol.atomRadius(mag[i]), 0, 6.2832); g.fill();
  }
  let low = -Infinity;
  for (let i = 0; i < n; i++) low = Math.max(low, P[i * 3 + 1]);
  return low; // its lowest star: the name goes under it
}

// ------------------------------------------------------------------ choosing: which one next, never one already in view, rarely one just seen
const molOnScreen = new Set(), molRecent = [];
function molSeed(salt = 0) {
  const hour = Math.floor(Date.now() / 3.6e6), path = location.pathname.replace(/\/$/, "/index.html");
  return mulberry((hashStr(path, Math.imul(hour + 1, 2654435761) >>> 0) ^ Math.imul(salt + 1, 40503)) >>> 0);
}
const molAsked = new URLSearchParams(location.search).get("mol"); // ?mol=lsd: that one, first, to look at it
function molPick(rnd) {
  if (molAsked && MOLECULES[molAsked] && !molOnScreen.has(molAsked) && !molRecent.includes(molAsked)) { molRecent.push(molAsked); return molAsked; }
  const keys = Object.keys(MOLECULES).filter((k) => !molOnScreen.has(k));
  const fresh = keys.filter((k) => !molRecent.includes(k));
  const pool = fresh.length ? fresh : keys;
  // the hour's seed proposes, chance disposes: a seeded pick, swapped one time in three for a truly random one
  const k = pool[Math.floor((Math.random() < 0.33 ? Math.random() : rnd()) * pool.length)];
  molRecent.push(k); if (molRecent.length > Object.keys(MOLECULES).length - 4) molRecent.shift(); // everyone has a turn before anyone has a second
  return k;
}

// ------------------------------------------------------------------ the sky's visitors
// zone(): the free part of the frame {x0, x1, y0, y1}; clear(x, y, r): how far (px) a figure of radius r at x, y
// stays from the words, the Moon and the constellations (negative: on top of one); unit(): the bond length in px.
// The clearest path is chosen, but a crowded sky does not keep a molecule away (since the sky shows every figure,
// there is rarely a stretch clear of them all); only the Moon (moon(x, y, r), same sign) is never crossed.
function moleculeVisitors({ salt = 0, zone, clear, unit, moon = () => Infinity }) {
  const rnd = molSeed(salt), M = SKY.mol, lanes = [], live = [];
  const between = ([a, b]) => a + Math.random() * (b - a);
  const now = () => performance.now() / 1000;

  function start(lane, t, age = 0) {
    const key = molPick(rnd), shape = molShape(key), z = zone(), u = Math.min(unit() * (shape.ext < M.smallExt ? M.small : 1), (Math.min(z.x1 - z.x0, z.y1 - z.y0) * 0.42) / shape.ext);
    const r = shape.ext * u * 1.1, dur = between(M.visitSeconds), len = between(M.travel) * Math.max(80, z.x1 - z.x0);
    // the best of a dozen paths: the one that keeps farthest from everything along its way
    let best = null;
    for (let i = 0; i < 12; i++) {
      const sx = z.x0 + r + (Math.random() * 0.3 + rnd() * 0.7) * Math.max(1, z.x1 - z.x0 - 2 * r);
      const sy = z.y0 + r + (Math.random() * 0.3 + rnd() * 0.7) * Math.max(1, z.y1 - z.y0 - 2 * r);
      const th = rnd() * 6.2832, ex = Math.min(z.x1 - r, Math.max(z.x0 + r, sx + Math.cos(th) * len)), ey = Math.min(z.y1 - r, Math.max(z.y0 + r, sy + Math.sin(th) * len * 0.5));
      let c = Infinity, m = Infinity;
      // the one already there: its whole way, the name included, is left to it
      for (const o of live) for (let k = 0; k <= 4; k++) for (let j = 0; j <= 4; j++)
        m = Math.min(m, Math.hypot(o.sx + ((o.ex - o.sx) * j) / 4 - sx - ((ex - sx) * k) / 4, o.sy + ((o.ey - o.sy) * j) / 4 - sy - ((ey - sy) * k) / 4) - o.r - r - M.apart);
      for (let k = 0; k <= 4; k++) {
        const px = sx + ((ex - sx) * k) / 4, py = sy + ((ey - sy) * k) / 4;
        c = Math.min(c, clear(px, py, r * 0.8)); m = Math.min(m, moon(px, py, r));
      }
      if (m >= 0 && (!best || c > best.c)) best = { sx, sy, ex, ey, c };
    }
    if (!best) { molRecent.splice(molRecent.lastIndexOf(key), 1); lanes[lane] = { next: t + between(M.gapSeconds) }; return; } // only paths across the Moon or the other one: wait, and keep its turn
    const v = { lane, key, shape, name: shape.name, u, r, t0: t - age * dur, dur, ...best, spin: molSpin(rnd, reduceMotion), x: best.sx, y: best.sy, a: 0 };
    molOnScreen.add(key); live.push(v); lanes[lane] = { v };
  }
  // at first: one already on its way more often than not, a second one rarely; with reduced motion one, still
  const t0 = now();
  if (reduceMotion) { if (rnd() < 0.7) start(0, t0, 0.5); }
  else {
    if (molAsked || rnd() < M.firstOdds[0]) start(0, t0, 0.15 + Math.random() * 0.6); else lanes[0] = { next: t0 + between([8, 70]) };
    if (rnd() < M.firstOdds[1]) start(1, t0, Math.random() * 0.4); else lanes[1] = { next: t0 + between(M.gapSeconds) * 2 };
  }
  let last = t0;
  return {
    live,
    // advance the clock: fade, drift, turn; retire the finished ones and invite the next
    step() {
      const t = now(), dt = Math.min(0.25, t - last); last = t;
      if (reduceMotion) { for (const v of live) v.a = 1; return live; }
      for (let i = live.length - 1; i >= 0; i--) {
        const v = live[i], u = (t - v.t0) / v.dur;
        if (u >= 1) { live.splice(i, 1); molOnScreen.delete(v.key); lanes[v.lane] = { next: t + between(M.gapSeconds) }; continue; }
        const e = u * u * (3 - 2 * u); // ease along the path
        v.x = v.sx + (v.ex - v.sx) * e; v.y = v.sy + (v.ey - v.sy) * e;
        const f = M.fade, s = (x) => x * x * (3 - 2 * x);
        v.a = u < f ? s(u / f) : u > 1 - f ? s((1 - u) / f) : 1;
        v.spin.step(t, dt);
      }
      for (let i = 0; i < 2; i++) if (lanes[i] && !lanes[i].v && t >= lanes[i].next && live.length < M.atOnce) start(i, t);
      return live;
    },
    // lineA, starA: the figures' line alpha and star brightness now; hotLine: a figure's line when pointed at
    paint(g, { lineA, starA, hotLine, line, star, hot, t }) {
      for (const v of live) {
        const h = v.name === hot;
        const low = paintMolecule(g, v.shape, v.spin.R, { x: v.x, y: v.y, unit: v.u, line, star, t, still: reduceMotion, sky: { lineA: (h ? Math.max(lineA, hotLine) : lineA * M.lineGain) * v.a, starA: (h ? Math.max(starA, 0.9) : starA) * v.a } });
        if (h) continue; // pointed at, it has the label every figure gets
        g.save();
        g.font = 'italic 400 15px "Site Serif", Georgia, serif'; g.textAlign = "center"; g.textBaseline = "top"; g.letterSpacing = "1.2px";
        g.fillStyle = `rgba(${(star ?? line).join(",")},${(M.nameAlpha * Math.min(1, starA) * v.a).toFixed(3)})`;
        g.fillText(v.name, v.x, low + 14);
        g.restore();
      }
    },
    // when the frame changes size, the ones in flight keep their share of it
    rescale(sx, sy) { for (const v of live) for (const k of ["sx", "ex", "x"]) v[k] *= sx; for (const v of live) for (const k of ["sy", "ey", "y"]) v[k] *= sy; },
    stop() { for (const v of live) molOnScreen.delete(v.key); live.length = 0; },
  };
}

/* ------------------------------------------------------------------ the margins: now and then a molecule beside a section or in the footer */
// Faint, each in its own place, never two on one screen, and not always there: each slot is filled more often than not.
onPage((signal) => {
  const rnd = molSeed(97);
  const secs = $$("main section").filter((s) => !s.parentElement.closest("section") && !s.matches(".hero, .band-top, .stage, .closing") && s.offsetHeight > 360);
  const slots = [];
  if (secs.length) slots.push(secs[Math.min(1, secs.length - 1)]);
  if (secs.length > 3) slots.push(secs[Math.min(secs.length - 1, Math.max(3, Math.floor(secs.length * 0.7)))]);
  const foot = $("footer");
  if (foot) $(".mol-drift", foot)?.remove(); // the footer's molecule changes with the page
  if (foot) slots.push(foot);
  const made = slots.filter(() => (Math.random() < 0.3 ? Math.random() : rnd()) < SKY.mol.marginOdds).map((host, k) => {
    const key = molPick(rnd), el = document.createElement("span");
    el.className = `mol-drift ${k % 2 ? "left" : "right"}`;
    el.dataset.mol = key;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<canvas></canvas><span class="mol-name">${esc(MOLECULES[key].name)}</span>`;
    host.classList.add("has-mol");
    host.append(el);
    return margin(el, molShape(key));
  });
  signal.addEventListener("abort", () => made.forEach((x) => x.stop()));

  function margin(el, shape) {
    const cv = $("canvas", el), g = cv.getContext("2d"), side = 168, unit = (side / 2 - 12) / shape.ext, dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = cv.height = side * dpr; cv.style.width = cv.style.height = `${side}px`;
    const spin = molSpin(rnd, reduceMotion);
    let ink = [204, 204, 204];
    const colours = () => {
      const v = getComputedStyle(document.documentElement).getPropertyValue("--ink-2").trim(), m = v.match(/^#([0-9a-f]{6})$/i);
      if (m) ink = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    };
    let lastT = 0;
    function paint(t) {
      spin.step(t, lastT ? Math.min(0.25, t - lastT) : 0); lastT = t;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintMolecule(g, shape, spin.R, { x: side / 2, y: side / 2, unit, alpha: 1, bondA: 0.55, atomA: 1, line: ink, star: ink, t, still: reduceMotion });
    }
    colours(); paint(0);
    let on = false, raf = 0, last = 0, stopped = false;
    const loop = (now) => { if (!on || stopped) return; raf = requestAnimationFrame(loop); if (now - last < 70) return; last = now; paint(now / 1000); };
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting && !reduceMotion; if (on) { lastT = 0; raf = requestAnimationFrame(loop); } });
    io.observe(el);
    const mo = new MutationObserver(() => { colours(); paint(performance.now() / 1000); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-phase"] });
    document.addEventListener("tlonix:redraw", () => paint(performance.now() / 1000), { signal }); // the canvas came back empty (theme.js)
    molOnScreen.add(shape.key);
    // its name, for a pointer that rests on it or a finger that taps it (host-level hit check works even when z-index sits behind .wrap)
    let tm;
    const showName = () => { el.classList.add("named"); clearTimeout(tm); tm = setTimeout(() => el.classList.remove("named"), 2600); };
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left - 12 && e.clientX <= r.right + 12 && e.clientY >= r.top - 12 && e.clientY <= r.bottom + 12) showName();
    };
    const hostEl = el.parentElement;
    el.addEventListener("pointerenter", showName); el.addEventListener("pointerdown", showName);
    hostEl?.addEventListener("pointermove", onMove, { signal });
    return { stop() { stopped = true; io.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); molOnScreen.delete(shape.key); } };
  }
});
