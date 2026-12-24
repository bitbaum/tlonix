// Plates in bone, chrome and silicon, drawn here for the size of the screen and the hour of the visitor.
// Each is painted once into an offscreen canvas; only a little light moves over it, and none under reduced motion.
//   <canvas class="bio" data-piece="nave|spine|forks|wafer|orbis|rotor|seahorse" data-seed="1" aria-hidden="true"></canvas>
onPage(function bio(signal) {
  const plates = $$("canvas.bio");
  if (!plates.length) return;

  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  function rng(seed) {
    let a = (seed * 2654435761) >>> 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------------------------------------------------------------- the hour's colours */
  const probe = document.createElement("canvas").getContext("2d");
  function colourOf(value, fallback) {
    probe.fillStyle = fallback; probe.fillStyle = value || fallback;
    const v = probe.fillStyle;
    return v[0] === "#" ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.match(/[\d.]+/g).slice(0, 3).map(Number);
  }
  let K; // { ground, accent, phosphor, light, dpr }
  function readColours(dpr) {
    const cs = getComputedStyle(document.documentElement);
    const g = cs.getPropertyValue("--ground-rgb").split(",").map(Number);
    const ground = g.length === 3 && g.every((n) => n >= 0) ? g : [4, 4, 5];
    K = {
      ground, dpr, light: ground[0] + ground[1] + ground[2] > 384,
      accent: colourOf(cs.getPropertyValue("--accent").trim(), "#e8c07a"),
      phosphor: colourOf(cs.getPropertyValue("--phosphor").trim(), "#7fe0d0"),
    };
  }

  // Bone, from shadow to the last highlight. Chrome is the same ramp, a shade cooler.
  const RAMP = [[0, [5, 5, 6]], [0.16, [24, 23, 23]], [0.36, [64, 62, 58]], [0.58, [124, 119, 110]], [0.78, [188, 182, 168]], [0.96, [232, 227, 214]], [1.25, [255, 253, 247]]];
  function tone(b, chrome = 0, haze = 0) {
    b = clamp(b, 0, 1.25);
    let i = 1; while (i < RAMP.length - 1 && RAMP[i][0] < b) i++;
    const [b0, c0] = RAMP[i - 1], [b1, c1] = RAMP[i];
    let c = mix(c0, c1, (b - b0) / (b1 - b0));
    if (chrome) c = [c[0] * (1 - 0.05 * chrome), c[1] * (1 - 0.012 * chrome), Math.min(255, c[2] * (1 + 0.05 * chrome))];
    return haze ? mix(c, K.ground, haze) : c;
  }

  /* ---------------------------------------------------------------- light on a curved surface */
  const L = (() => { const v = [-0.46, -0.72, 0.52], n = Math.hypot(...v); return v.map((x) => x / n); })();
  // Brightness of a surface whose normal is (nx, ny, nz), screen y down, nz towards the eye.
  // Bone is matte; chrome mirrors a bright sky above a dark horizon, which is what makes metal read as metal.
  function shade(nx, ny, nz, chrome) {
    const ndl = nx * L[0] + ny * L[1] + nz * L[2];
    const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;
    const spec = Math.max(0, rx * L[0] + ry * L[1] + rz * L[2]) ** 26;
    const up = -ry;
    const env = up > 0.1 ? 0.48 + 0.5 * Math.sqrt(up) : up > -0.16 ? 0.05 + 0.4 * smooth(0.02, 0.1, up) : 0.2 + 0.22 * Math.min(1, -up - 0.16);
    const rim = (1 - nz) ** 3;
    const bone = 0.07 + 0.8 * Math.max(0, ndl) + 0.22 * rim * Math.max(0, -ndl + 0.3);
    const metal = 0.05 + 0.72 * env * (0.45 + 0.55 * nz) + 0.22 * Math.max(0, ndl);
    return lerp(bone, metal, chrome) * (0.5 + 0.5 * smooth(0, 0.35, nz)) + 0.85 * spec;
  }

  const stopCache = new Map();
  const STEPS = 12, ANGLES = 128;
  // Colour stops across a tube whose cross-section normal points along `ang`.
  function stopsFor(nx, ny, o) {
    const a = Math.round(((Math.atan2(ny, nx) / TAU) + 1) * ANGLES) % ANGLES;
    const key = `${a}|${o.chrome}|${o.lift || 0}|${Math.round((o.haze || 0) * 60)}`;
    let s = stopCache.get(key);
    if (s) return s;
    const ang = (a / ANGLES) * TAU, ux = Math.cos(ang), uy = Math.sin(ang);
    s = [];
    for (let i = 0; i <= STEPS; i++) {
      const k = ((2 * i) / STEPS - 1) * 0.985, nz = Math.sqrt(1 - k * k);
      s.push([i / STEPS, rgba(tone(shade(k * ux, k * uy, nz, o.chrome) * (1 + (o.lift || 0)), o.chrome, o.haze || 0))]);
    }
    stopCache.set(key, s);
    return s;
  }
  function across(c, x, y, nx, ny, half, o) {
    const g = c.createLinearGradient(x - nx * half, y - ny * half, x + nx * half, y + ny * half);
    for (const [t, col] of stopsFor(nx, ny, o)) g.addColorStop(t, col);
    return g;
  }

  /* ---------------------------------------------------------------- tubes, ribs, knuckles, veins */
  // pts: [[x, y, width], ...] in device pixels. Returns the resampled spine with normals.
  function resample(pts) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0, w0] = pts[i], [x1, y1, w1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0), step = clamp(Math.min(w0, w1) * 0.14, 0.8, 5);
      const n = Math.max(1, Math.ceil(len / step));
      for (let j = 0; j < n; j++) { const t = j / n; out.push({ x: lerp(x0, x1, t), y: lerp(y0, y1, t), w: lerp(w0, w1, t) }); }
    }
    const l = pts[pts.length - 1]; out.push({ x: l[0], y: l[1], w: l[2] });
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
      const tx = b.x - a.x, ty = b.y - a.y, d = Math.hypot(tx, ty) || 1;
      out[i].nx = -ty / d; out[i].ny = tx / d;
    }
    return out;
  }

  function tube(c, pts, o = {}) {
    o = { chrome: 0.4, ribs: 0, ribW: 1.26, proc: 0, haze: 0, outline: 1, ...o };
    const S = resample(pts);
    c.lineCap = "round";
    if (o.outline) {
      c.strokeStyle = rgba(K.ground);
      for (let i = 0; i < S.length - 1; i++) {
        const p = S[i], q = S[i + 1];
        c.lineWidth = (p.w + q.w) / 2 + 2 * Math.max(K.dpr, p.w * 0.07) * o.outline;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
      }
    }
    for (let i = 0; i < S.length - 1; i++) {
      const p = S[i], q = S[i + 1], w = (p.w + q.w) / 2;
      c.strokeStyle = across(c, p.x, p.y, p.nx, p.ny, w / 2, o);
      c.lineWidth = w;
      c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke();
    }
    if (o.ribs) {
      let acc = 0, k = 0;
      for (let i = 1; i < S.length - 1; i++) {
        acc += Math.hypot(S[i].x - S[i - 1].x, S[i].y - S[i - 1].y);
        if (acc >= S[i].w * o.ribs) { acc = 0; rib(c, S[i], o, k++); }
      }
    }
    return S;
  }

  function rib(c, p, o, k) {
    const w = p.w, ang = Math.atan2(-p.nx, p.ny), half = (w * o.ribW) / 2;
    c.fillStyle = rgba(tone(0.02, 0, o.haze), 0.55);
    c.beginPath(); c.ellipse(p.x, p.y, w * 0.24, half * 1.03, ang, 0, TAU); c.fill();
    if (o.proc && k % 2 === 0) for (const side of [-1, 1]) spur(c, p, side, half, o);
    c.fillStyle = across(c, p.x, p.y, p.nx, p.ny, half, { ...o, lift: 0.1 });
    c.beginPath(); c.ellipse(p.x, p.y, w * 0.13, half, ang, 0, TAU); c.fill();
  }

  // A thorn off a vertebra, swept back along the spine.
  function spur(c, p, side, half, o) {
    const w = p.w, tx = p.ny, ty = -p.nx, nx = p.nx * side, ny = p.ny * side;
    const bx = p.x + nx * half * 0.8, by = p.y + ny * half * 0.8;
    const ex = bx + nx * w * o.proc - tx * w * 0.42, ey = by + ny * w * o.proc - ty * w * 0.42;
    const g = c.createLinearGradient(bx, by, ex, ey);
    g.addColorStop(0, rgba(tone(0.62, o.chrome, o.haze))); g.addColorStop(0.55, rgba(tone(0.3, o.chrome, o.haze))); g.addColorStop(1, rgba(tone(0.12, o.chrome, o.haze)));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(bx - tx * w * 0.12, by - ty * w * 0.12);
    c.quadraticCurveTo(bx + nx * w * o.proc * 0.5 + tx * w * 0.02, by + ny * w * o.proc * 0.5 + ty * w * 0.02, ex, ey);
    c.quadraticCurveTo(bx + nx * w * o.proc * 0.4 + tx * w * 0.16, by + ny * w * o.proc * 0.4 + ty * w * 0.16, bx + tx * w * 0.14, by + ty * w * 0.14);
    c.closePath(); c.fill();
  }

  function knuckle(c, x, y, r, o = {}) {
    const chrome = o.chrome ?? 0.5, haze = o.haze || 0;
    c.fillStyle = rgba(K.ground);
    c.beginPath(); c.arc(x, y, r + Math.max(K.dpr, r * 0.12), 0, TAU); c.fill();
    const g = c.createRadialGradient(x + L[0] * r * 0.42, y + L[1] * r * 0.42, r * 0.04, x, y, r * 1.02);
    g.addColorStop(0, rgba(tone(1.18, chrome, haze))); g.addColorStop(0.22, rgba(tone(0.8, chrome, haze)));
    g.addColorStop(0.62, rgba(tone(0.3, chrome, haze))); g.addColorStop(0.88, rgba(tone(0.1, chrome, haze))); g.addColorStop(1, rgba(tone(0.36, chrome, haze)));
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }

  // The one colour: a thread of light, with a halo, along a list of points.
  function vein(c, pts, width, alpha = 1) {
    if (pts.length < 2) return;
    const path = () => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (const p of pts) c.lineTo(p[0], p[1]); };
    c.save();
    c.lineCap = c.lineJoin = "round";
    c.shadowColor = rgba(K.accent, K.light ? 0.5 : 0.85); c.shadowBlur = 10 * K.dpr;
    c.strokeStyle = rgba(K.accent, 0.9 * alpha); c.lineWidth = width; path(); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = rgba(mix(K.accent, [255, 250, 236], K.light ? 0.2 : 0.55), alpha); c.lineWidth = width * 0.4; path(); c.stroke();
    c.restore();
  }
  function glow(c, x, y, r, alpha) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(mix(K.accent, [255, 248, 230], K.light ? 0.1 : 0.5), alpha));
    g.addColorStop(0.18, rgba(K.accent, alpha * 0.45)); g.addColorStop(1, rgba(K.accent, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // A polyline measured, so light can travel along it.
  function track(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum, len: cum[cum.length - 1] };
  }
  function at(tr, d) {
    let i = 1; while (i < tr.cum.length - 1 && tr.cum[i] < d) i++;
    const t = clamp((d - tr.cum[i - 1]) / (tr.cum[i] - tr.cum[i - 1] || 1), 0, 1);
    return [lerp(tr.pts[i - 1][0], tr.pts[i][0], t), lerp(tr.pts[i - 1][1], tr.pts[i][1], t)];
  }
  // A short travelling glint: brightest at its head, fading behind.
  function pulse(c, tr, head, len, width) {
    const n = 10;
    c.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const d0 = head - len * (1 - i / n), d1 = head - len * (1 - (i + 1) / n);
      if (d1 < 0 || d0 > tr.len) continue;
      const a = at(tr, Math.max(0, d0)), b = at(tr, Math.min(tr.len, d1)), k = (i + 1) / n;
      c.strokeStyle = rgba(mix(K.accent, [255, 250, 236], K.light ? 0.15 : 0.6 * k), 0.9 * k);
      c.lineWidth = width * (0.5 + 0.5 * k);
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
    }
  }

  /* ---------------------------------------------------------------- the pieces */
  const PIECES = {};

  // A die-shot that becomes a nave: vertebral pointed arches receding to one point of light,
  // the floor routed like silicon.
  PIECES.nave = (c, W, H, r) => {
    const wide = W > H * 1.1;
    const cx = W * (wide ? 0.63 : 0.5), cy = H * (wide ? 0.4 : 0.36);
    const f = wide ? Math.min(H * 0.62, W * 0.36) : W * 0.6;
    const P = (X, Y, Z) => [cx + (X * f) / Z, cy - (Y * f) / Z];
    const Z0 = wide ? 1.8 : 1.5, DZ = 0.5, N = 22, FAR = Z0 + DZ * (N - 1);
    const haze = (z) => clamp(1 - Math.exp(-(z - Z0) * 0.26), 0, 0.93);

    glow(c, cx, cy + f * 0.05 / FAR, Math.min(W, H) * 0.3, K.light ? 0.16 : 0.22);

    // the floor: buses running to the vanishing point, rungs across them, two of them lit
    const lanes = 26, pitch = 1.9 / lanes, lit = [Math.floor(lanes / 2) - 4, Math.floor(lanes / 2) + 3];
    const ends = [];
    c.lineCap = "butt";
    for (let i = 0; i < lanes; i++) {
      const X = -0.95 + pitch * (i + 0.5), zEnd = lit.includes(i) ? 400 : Z0 * 0.8 + 1 + r() ** 1.6 * 13;
      ends.push(zEnd);
      if (lit.includes(i)) continue;
      for (let z = 0.75; z < zEnd; z += 0.25) {
        const z1 = Math.min(zEnd, z + 0.25), [x0, y0] = P(X, -1, z), [x1, y1] = P(X, -1, z1);
        c.strokeStyle = rgba(mix(tone(K.light ? 0.32 : 0.42, 0, haze(Math.max(Z0, z))), K.phosphor, 0.18), 0.85 * smooth(0.8, 2.6, z));
        c.lineWidth = Math.max(0.6 * K.dpr, (0.007 * f) / z);
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      }
      const [vx, vy] = P(X, -1, zEnd), s = Math.max(K.dpr, (0.018 * f) / zEnd);
      c.fillStyle = rgba(tone(K.light ? 0.25 : 0.62, 0, haze(Math.max(Z0, zEnd))));
      c.fillRect(vx - s / 2, vy - s / 2, s, s);
    }
    for (let k = 0; k < 36; k++) {
      const z = 0.9 + r() ** 1.8 * 10, i = Math.floor(r() * (lanes - 4)), span = 1 + Math.floor(r() * 4);
      if (ends[i] < z || ends[i + span] < z || lit.some((l) => l >= i && l <= i + span)) continue;
      const [x0, y] = P(-0.95 + pitch * (i + 0.5), -1, z), [x1] = P(-0.95 + pitch * (i + span + 0.5), -1, z);
      c.strokeStyle = rgba(tone(K.light ? 0.34 : 0.42, 0, haze(Math.max(Z0, z))), 0.8 * smooth(0.8, 2.6, z));
      c.lineWidth = Math.max(0.5 * K.dpr, (0.005 * f) / z);
      c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke();
    }
    const litTracks = lit.map((i) => {
      const X = -0.95 + pitch * (i + 0.5), pts = [];
      for (let z = 0.75; z < 300; z *= 1.08) pts.push(P(X, -1, z));
      vein(c, pts, Math.max(K.dpr, f * 0.004), 0.75);
      return track(pts);
    });

    // the arches and the tendons threaded through them, from the far end forward
    const arch = (z, k) => {
      const pts = [], wob = (Y) => 0.014 * Math.sin(Y * 8 + k * 2.3);
      const width = (Y) => (0.07 + 0.024 * (1 - (Y + 1) / 2.6)) * (1 + 0.45 * Math.exp(-(Y + 1) * 12));
      const push = (X, Y) => { const [x, y] = P(X + wob(Y), Y, z); pts.push([x, y, (width(Y) * f) / z]); };
      for (let i = 0; i <= 10; i++) push(-1, -1 + (1.1 * i) / 10);
      for (let i = 1; i <= 26; i++) { const th = Math.PI - (Math.PI - 1.933) * (i / 26); push(0.55 + 1.55 * Math.cos(th), 0.1 + 1.55 * Math.sin(th)); }
      for (let i = 1; i <= 26; i++) { const th = 1.2086 * (1 - i / 26); push(-0.55 + 1.55 * Math.cos(th), 0.1 + 1.55 * Math.sin(th)); }
      for (let i = 1; i <= 10; i++) push(1, 0.1 - (1.1 * i) / 10);
      return pts;
    };
    const tendon = (X, Y, za, zb, w) => {
      const pts = [];
      for (let i = 0; i <= 6; i++) { const z = lerp(za, zb, i / 6), [x, y] = P(X, Y, z); pts.push([x, y, (w * f) / z]); }
      return pts;
    };
    for (let k = N - 1; k >= 0; k--) {
      const z = Z0 + DZ * k, zb = z + DZ, h = haze(z), hb = haze(zb);
      if (k < N - 1) {
        tube(c, tendon(0, 1.6, z, zb, 0.04), { chrome: 0.75, ribs: 0.62, ribW: 1.3, haze: (h + hb) / 2 });
      }
      tube(c, arch(z, k), { chrome: 0.22, ribs: 1.5, ribW: 1.42, haze: h });
    }
    const [px, py] = P(0, 0.05, FAR + 1);
    glow(c, px, py, Math.min(W, H) * 0.05, 0.9);

    return (o, t) => {
      for (const tr of litTracks) for (let j = 0; j < 2; j++) {
        const u = ((t * 0.045 + j * 0.5) % 1);
        pulse(o, tr, tr.len * (u ** 0.55), tr.len * 0.08, Math.max(1.4 * K.dpr, f * 0.006));
      }
      glow(o, px, py, Math.min(W, H) * (0.04 + 0.012 * Math.sin(t * 0.9)), 0.5);
    };
  };

  // A molecule whose last bond leaves as a trace, turns at right angles like silicon, and then grows into a spine.
  PIECES.spine = (c, W, H, r) => {
    const wide = W > H * 1.1;
    const keys = typeof MOLECULES === "object" ? ["dmt", "psilocybin", "mescaline", "serotonin", "mdma"].filter((k) => MOLECULES[k]) : [];
    const mol = keys.length ? MOLECULES[keys[Math.floor(r() * keys.length)]] : null;
    const L0 = wide
      ? { m: [0.16 * W, 0.4 * H], size: 0.3 * W, bond: H * 0.08, p0y: 0.62 * H, c: [[0.54 * W, 0.98 * H], [0.68 * W, -0.02 * H], [1.06 * W, 0.3 * H]], wmax: Math.min(0.13 * H, 0.08 * W) }
      : { m: [0.36 * W, 0.17 * H], size: 0.66 * W, bond: W * 0.085, p0y: 0.36 * H, c: [[1.1 * W, 0.5 * H], [-0.15 * W, 0.62 * H], [0.6 * W, 1.06 * H]], wmax: Math.min(0.2 * W, 0.08 * H) };

    // the molecule, turned so the atom that leaves points at the spine
    let atoms, bonds;
    if (mol) {
      const names = Object.keys(mol.atoms);
      const deg = Object.fromEntries(names.map((n) => [n, 0]));
      mol.bonds.forEach(([x, y]) => { deg[x]++; deg[y]++; });
      const pts = names.map((n) => mol.atoms[n]);
      const mx = pts.reduce((q, p) => q + p[0], 0) / pts.length, my = pts.reduce((q, p) => q + p[1], 0) / pts.length;
      const far = (n) => Math.hypot(mol.atoms[n][0] - mx, mol.atoms[n][1] - my);
      const exitName = names.filter((n) => deg[n] === 1).sort((x, y) => (atomOf(y) === "N") - (atomOf(x) === "N") || far(y) - far(x))[0] || names[0];
      const th = Math.atan2(mol.atoms[exitName][1] - my, mol.atoms[exitName][0] - mx) + (wide ? 0.25 : 0.5);
      const rot = pts.map(([x, y]) => { const dx = x - mx, dy = y - my; return [dx * Math.cos(-th) - dy * Math.sin(-th), -(dx * Math.sin(-th) + dy * Math.cos(-th))]; });
      const span = Math.max(...rot.map((p) => Math.hypot(p[0], p[1]))) * 2;
      const s = Math.min(L0.size / span, L0.bond);
      atoms = names.map((n, i) => ({ n, el: atomOf(n), x: L0.m[0] + rot[i][0] * s, y: L0.m[1] + rot[i][1] * s }));
      const idx = Object.fromEntries(names.map((n, i) => [n, i]));
      bonds = mol.bonds.map(([x, y, o]) => [atoms[idx[x]], atoms[idx[y]], o || 1]);
      atoms.exit = atoms[idx[exitName]]; atoms.s = s;
    } else {
      const s = L0.bond;
      atoms = Array.from({ length: 6 }, (_, i) => ({ n: "C" + i, el: "C", x: L0.m[0] + Math.cos((i / 6) * TAU) * s, y: L0.m[1] + Math.sin((i / 6) * TAU) * s }));
      bonds = atoms.map((q, i) => [q, atoms[(i + 1) % 6], i % 2 ? 2 : 1]);
      atoms.exit = atoms[0]; atoms.s = s;
    }
    const s = atoms.s, wb = s * 0.1, ex = atoms.exit;
    const cxm = atoms.reduce((q, p) => q + p.x, 0) / atoms.length, cym = atoms.reduce((q, p) => q + p.y, 0) / atoms.length;

    // faint silicon, gathered around where the spine will lie
    c.save();
    for (let k = 0; k < 150; k++) {
      let x = (wide ? 0.3 + r() * 0.75 : r()) * W, y = (wide ? r() : 0.28 + r() * 0.74) * H;
      c.beginPath(); c.moveTo(x, y);
      for (let k2 = 0; k2 < 3; k2++) { if (k2 % 2) y += (r() - 0.5) * H * 0.14; else x += (r() - 0.3) * W * 0.1; c.lineTo(x, y); }
      c.strokeStyle = rgba(mix(tone(K.light ? 0.42 : 0.3), K.phosphor, 0.12), K.light ? 0.3 : 0.45); c.lineWidth = K.dpr * 0.8; c.stroke();
      c.fillStyle = rgba(tone(K.light ? 0.38 : 0.42), 0.6); c.fillRect(x - K.dpr, y - K.dpr, 2 * K.dpr, 2 * K.dpr);
    }
    const fade = c.createRadialGradient(L0.c[1][0], H * 0.5, 0, L0.c[1][0], H * 0.5, Math.max(W, H) * 0.75);
    fade.addColorStop(0, "#000"); fade.addColorStop(0.5, "rgba(0,0,0,0.55)"); fade.addColorStop(1, "rgba(0,0,0,0)");
    c.globalCompositeOperation = "destination-in"; c.fillStyle = fade; c.fillRect(0, 0, W, H);
    c.restore();

    // the trace: out of the molecule, a right angle and a forty-five, then the curve takes over
    const p0 = [ex.x + (wide ? 0.16 * W : 0.14 * W), L0.p0y];
    const dy = p0[1] - ex.y, run = Math.max(s * 0.6, (p0[0] - ex.x - Math.abs(dy)) * 0.45);
    const bend = [[ex.x, ex.y], [ex.x + run, ex.y], [ex.x + run + Math.abs(dy), p0[1]], p0];
    const curve = [];
    for (let i = 0; i <= 110; i++) {
      const t = i / 110, u = 1 - t, [c1, c2, c3] = L0.c;
      const x = u * u * u * p0[0] + 3 * u * u * t * (p0[0] + (c1[0] - p0[0]) * 0.5) + 3 * u * t * t * c2[0] + t * t * t * c3[0];
      const y = u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * c3[1];
      curve.push([x, y, lerp(wb * 0.9, L0.wmax, smooth(0, 0.62, t))]);
    }
    for (const side of [-1, 1]) {
      const S = resample(curve);
      const pts = S.filter((_, i) => i % 3 === 0).map((p) => [p.x + p.nx * p.w * 0.64 * side, p.y + p.ny * p.w * 0.64 * side, Math.max(wb * 0.4, p.w * 0.11)]);
      tube(c, pts, { chrome: 0.8, ribs: 1.6, ribW: 1.4 });
    }
    tube(c, bend.map(([x, y]) => [x, y, wb * 0.9]), { chrome: 0.85 });
    for (const [x, y] of bend.slice(1)) knuckle(c, x, y, wb * 0.95, { chrome: 0.85 });
    const S = tube(c, curve, { chrome: 0.42, ribs: 0.6, ribW: 1.36, proc: 0.6 });

    for (const [p, q, o] of bonds) {
      const dx = q.x - p.x, dy2 = q.y - p.y, d = Math.hypot(dx, dy2), ux = dx / d, uy = dy2 / d;
      tube(c, [[p.x, p.y, wb], [q.x, q.y, wb]], { chrome: 0.5 });
      if (o === 2) {
        let nx = -uy, ny = ux;
        if ((cxm - (p.x + q.x) / 2) * nx + (cym - (p.y + q.y) / 2) * ny < 0) { nx = -nx; ny = -ny; }
        const off = s * 0.2, sh = d * 0.17;
        tube(c, [[p.x + nx * off + ux * sh, p.y + ny * off + uy * sh, wb * 0.6], [q.x + nx * off - ux * sh, q.y + ny * off - uy * sh, wb * 0.6]], { chrome: 0.6 });
      }
    }
    for (const q of atoms) knuckle(c, q.x, q.y, q.el === "C" ? wb * 0.85 : wb * 1.5, { chrome: q.el === "C" ? 0.4 : 0.75 });

    const back = S.filter((_, i) => i % 2 === 0).map((p) => [p.x - p.nx * p.w * 0.26, p.y - p.ny * p.w * 0.26]);
    const veinPts = [...bend.slice(0, -1), ...back];
    vein(c, veinPts, Math.max(1.2 * K.dpr, wb * 0.32));
    glow(c, ex.x, ex.y, wb * 7, 0.9);
    const tr = track(veinPts);
    return (o, t) => {
      for (let j = 0; j < 2; j++) pulse(o, tr, ((t * 0.07 + j * 0.5) % 1.15) * tr.len, tr.len * 0.07, Math.max(1.6 * K.dpr, wb * 0.5));
      glow(o, ex.x, ex.y, wb * (4 + 1.5 * Math.sin(t * 1.1)), 0.5);
    };
  };

  // Every generation kept: a tree of ribbed bone, one path lit from the root to the present.
  PIECES.forks = (c, W, H, r) => {
    const wide = W > H * 1.1;
    const root = wide ? [0.72 * W, 1.04 * H] : [0.6 * W, 1.03 * H];
    const len0 = wide ? H * 0.27 : H * 0.2, w0 = wide ? Math.min(H * 0.056, W * 0.036) : W * 0.07, maxD = 5;
    const target = wide ? [0.9 * W, 0.12 * H] : [0.82 * W, 0.12 * H];
    const calm = (x, y) => wide && x < 0.45 * W && y > 0.5 * H;
    function grow(x, y, a, len, w, d) {
      const pts = [], bend = (r() - 0.5) * 0.7, wob = r() * TAU;
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        pts.push([x, y, w * (1 - 0.3 * t)]);
        if (i < 18) { a += bend / 18 + Math.sin(t * 6 + wob) * 0.012; x += (Math.cos(a) * len) / 18; y += (Math.sin(a) * len) / 18; }
      }
      const node = { pts, d, x, y, w: w * 0.7, kids: [] };
      if (d < maxD) {
        const n = d > 1 && r() < 0.18 ? 3 : 2, spread = 0.36 + r() * 0.18 + d * 0.05;
        for (let k = 0; k < n; k++) {
          const ca = a + (n === 2 ? (k ? 1 : -1) * spread : (k - 1) * spread * 1.1) + (r() - 0.5) * 0.12;
          const cl = len * (0.7 + r() * 0.14), ex = x + Math.cos(ca) * cl, ey = y + Math.sin(ca) * cl;
          if (ey < -H * 0.04 || ex < -W * 0.02 || ex > W * 1.02 || calm(ex, ey)) continue;
          node.kids.push(grow(x, y, ca, cl, w * 0.7, d + 1));
        }
      }
      return node;
    }
    const tree = grow(root[0], root[1], -Math.PI / 2 - (wide ? 0.12 : 0.08), len0, w0, 0);
    const tips = []; (function walk(n, path) { const p = [...path, n]; if (!n.kids.length) tips.push(p); n.kids.forEach((k) => walk(k, p)); })(tree, []);
    const litPath = tips.reduce((best, p) => { const e = p[p.length - 1], d = Math.hypot(e.x - target[0], e.y - target[1]) - p.length * H * 0.02; return !best || d < best.d ? { p, d } : best; }, null).p;
    (function draw(n) {
      n.S = tube(c, n.pts, { chrome: 0.28 + n.d * 0.07, ribs: 0.82, ribW: 1.28, proc: n.d < 2 ? 0.5 : 0, haze: n.d > 3 ? (n.d - 3) * 0.08 : 0 });
      n.kids.forEach(draw);
      if (n.kids.length) knuckle(c, n.x, n.y, n.w * 1.05, { chrome: 0.45 });
      else knuckle(c, n.x, n.y, Math.max(2.4 * K.dpr, n.w * 1.25), { chrome: 0.6 });
    })(tree);
    const veinPts = litPath.flatMap((n) => n.S.filter((_, i) => i % 2 === 0).map((p) => [p.x - p.nx * p.w * 0.22, p.y - p.ny * p.w * 0.22]));
    vein(c, veinPts, Math.max(1.3 * K.dpr, w0 * 0.07));
    for (const n of litPath.slice(0, -1)) glow(c, n.x, n.y, n.w * 2.2, 0.35);
    const tip = litPath[litPath.length - 1];
    glow(c, tip.x, tip.y, Math.max(14 * K.dpr, tip.w * 7), 1);
    const tr = track(veinPts);
    return (o, t) => {
      pulse(o, tr, ((t * 0.06) % 1.1) * tr.len, tr.len * 0.09, Math.max(1.8 * K.dpr, w0 * 0.09));
      glow(o, tip.x, tip.y, Math.max(10 * K.dpr, tip.w * (4 + 1.5 * Math.sin(t * 0.8))), 0.6);
    };
  };

  // A wafer of identical dies, the same book printed over and over, lying in the light; one die is lit.
  PIECES.wafer = (c, W, H, r) => {
    const wide = W > H * 1.1;
    const cx = wide ? 0.68 * W : 0.5 * W, cy = wide ? 0.44 * H : 0.4 * H;
    const R = wide ? Math.min(0.62 * H, 0.3 * W) : Math.min(0.46 * W, 0.32 * H), sy = wide ? 0.56 : 0.62;
    const disc = (ctx, rr = R, dy = 0) => { ctx.beginPath(); ctx.ellipse(cx, cy + dy, rr, rr * sy, 0, 0, TAU); };
    const thick = R * 0.03;

    // its shadow, its edge, its mirror face
    c.save(); c.translate(cx, cy + thick * 4); c.scale(1, sy);
    const sh = c.createRadialGradient(0, 0, R * 0.85, 0, 0, R * 1.18);
    sh.addColorStop(0, `rgba(0,0,0,${K.light ? 0.16 : 0.5})`); sh.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = sh; c.beginPath(); c.arc(0, 0, R * 1.18, 0, TAU); c.fill();
    c.restore();
    const edge = c.createLinearGradient(cx - R, 0, cx + R, 0);
    [[0, 0.12], [0.22, 0.5], [0.4, 0.2], [0.62, 0.75], [0.8, 0.25], [1, 0.1]].forEach(([t, b]) => edge.addColorStop(t, rgba(tone(b, 1))));
    c.fillStyle = edge; disc(c, R, thick); c.fill();
    const face = c.createLinearGradient(0, cy - R * sy, 0, cy + R * sy);
    [[0, 0.46], [0.18, 0.3], [0.45, 0.13], [0.8, 0.09], [1, 0.16]].forEach(([t, b]) => face.addColorStop(t, rgba(tone(b, 1))));
    c.fillStyle = face; disc(c); c.fill();

    // one die, drawn once at its size and stamped across the face
    const cols = wide ? 27 : 21, dw = (2 * R) / cols, dh = dw * 1.22, gap = dw * 0.08;
    const tw = Math.max(3, Math.round(dw - gap)), th = Math.max(3, Math.round((dh - gap) * sy));
    const tile = document.createElement("canvas"); tile.width = tw; tile.height = th;
    const t = tile.getContext("2d"), tr = rng(11), line = Math.max(0.5, tw / 90);
    t.fillStyle = "rgba(255,255,255,0.06)"; t.fillRect(0, 0, tw, th);
    const block = (x, y, w, h, a) => {
      t.fillStyle = `rgba(255,255,255,${a})`; t.fillRect(x * tw, y * th, w * tw, h * th);
      t.strokeStyle = "rgba(255,255,255,0.1)"; t.lineWidth = line; t.beginPath();
      for (let xx = x * tw + 1; xx < (x + w) * tw; xx += Math.max(1.5, tw / 40)) { t.moveTo(xx, y * th); t.lineTo(xx, (y + h) * th); }
      t.stroke();
    };
    block(0.08, 0.08, 0.4, 0.36, 0.08); block(0.52, 0.08, 0.4, 0.36, 0.08);
    for (let k = 0; k < 60; k++) { t.fillStyle = `rgba(255,255,255,${0.03 + tr() * 0.1})`; t.fillRect((0.08 + tr() * 0.8) * tw, (0.52 + tr() * 0.38) * th, tr() * tw * 0.12 + 0.5, tr() * th * 0.05 + 0.5); }
    t.fillStyle = "rgba(255,255,255,0.22)"; t.fillRect(0.06 * tw, 0.47 * th, 0.88 * tw, Math.max(0.6, th * 0.015));

    c.save(); disc(c, R * 0.985); c.clip();
    const half = Math.ceil(cols / 2) + 1, lightDie = wide ? [3, -4] : [2, -3];
    let litRect = null;
    for (let j = -half - 3; j <= half + 3; j++) for (let i = -half; i <= half; i++) {
      const u0 = (i - 0.5) * dw + gap / 2, v0 = (j - 0.5) * dh + gap / 2, u1 = u0 + dw - gap, v1 = v0 + dh - gap;
      const far = Math.max(...[[u0, v0], [u1, v0], [u0, v1], [u1, v1]].map(([u, v]) => Math.hypot(u, v) / R));
      const near = Math.hypot(clamp(0, u0, u1), clamp(0, v0, v1)) / R;
      if (near > 1) continue;
      const x = cx + u0, y = cy + v0 * sy;
      if (far > 0.96) { c.fillStyle = "rgba(255,255,255,0.03)"; c.fillRect(x, y, tw, th); continue; }
      c.drawImage(tile, x, y);
      if (i === lightDie[0] && j === lightDie[1]) litRect = [x, y, tw, th];
    }
    c.globalCompositeOperation = "screen";
    const streak = c.createLinearGradient(cx - R * 0.6, cy - R * sy, cx + R * 0.2, cy + R * sy);
    [[0, 0], [0.4, 0], [0.47, 0.1], [0.5, 0.16], [0.53, 0.1], [0.6, 0], [1, 0]].forEach(([s, a]) => streak.addColorStop(s, `rgba(240,242,248,${a})`));
    c.fillStyle = streak; c.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    const sheen = c.createLinearGradient(0, cy - R * sy, 0, cy + R * sy);
    [[0, 0.22], [0.1, 0.12], [0.24, 0.02], [0.55, 0], [0.7, 0.05], [0.78, 0], [1, 0]].forEach(([s, a]) => sheen.addColorStop(s, `rgba(232,236,244,${a})`));
    c.fillStyle = sheen; c.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    c.restore();

    // the rim, and the notch
    c.lineWidth = Math.max(K.dpr, R * 0.008);
    const rim = c.createConicGradient ? c.createConicGradient(-0.4, cx, cy) : c.createLinearGradient(cx - R, cy, cx + R, cy);
    [[0, 0.4], [0.18, 0.95], [0.34, 0.3], [0.5, 0.2], [0.68, 0.7], [0.82, 0.25], [1, 0.4]].forEach(([s, b]) => rim.addColorStop(s, rgba(tone(b, 1))));
    c.strokeStyle = rim; disc(c, R * 0.996); c.stroke();
    const nw = R * 0.012, ny = cy + R * sy;
    c.fillStyle = rgba(K.ground); c.beginPath(); c.moveTo(cx - nw, ny + thick); c.lineTo(cx - nw, ny); c.lineTo(cx, ny - nw * sy * 1.6); c.lineTo(cx + nw, ny); c.lineTo(cx + nw, ny + thick); c.fill();

    if (litRect) {
      const [x, y, w, h] = litRect;
      c.fillStyle = rgba(K.accent, 0.14); c.fillRect(x, y, w, h);
      c.save(); c.shadowColor = rgba(K.accent, 0.9); c.shadowBlur = 8 * K.dpr;
      c.strokeStyle = rgba(K.accent); c.lineWidth = Math.max(K.dpr, w * 0.03); c.strokeRect(x, y, w, h); c.restore();
    }
    return (o, time) => {
      o.save(); disc(o, R * 0.985); o.clip();
      const p = ((time * 0.03) % 1.5) - 0.25, x0 = cx - R + p * 2 * R;
      const g = o.createLinearGradient(x0 - R * 0.35, 0, x0 + R * 0.35, 0);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.5, rgba(mix(K.phosphor, [255, 255, 255], 0.5), K.light ? 0.05 : 0.07)); g.addColorStop(1, "rgba(0,0,0,0)");
      o.globalCompositeOperation = "screen"; o.fillStyle = g; o.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      o.restore();
      if (litRect) { const [x, y, w, h] = litRect; glow(o, x + w / 2, y + h / 2, w * (1.2 + 0.4 * Math.sin(time * 0.8)), 0.4); }
    };
  };

  // Machines connected to machines: a globe grown as a lattice, a ribbed ring around it, a few jobs in flight.
  PIECES.orbis = (c, W, H, r) => {
    const wide = W > H * 1.1;
    const cx = wide ? 0.68 * W : 0.5 * W, cy = wide ? 0.46 * H : 0.4 * H;
    const R = wide ? Math.min(0.38 * H, 0.25 * W) : Math.min(0.34 * W, 0.24 * H);
    const N = 110, tilt = 0.42, spin = r() * TAU;
    const nodes = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N, rad = Math.sqrt(1 - y * y), th = i * 2.399963 + (r() - 0.5) * 0.25;
      let p = [Math.cos(th) * rad, y + (r() - 0.5) * 0.03, Math.sin(th) * rad];
      const n = Math.hypot(...p); p = p.map((v) => v / n);
      const x1 = p[0] * Math.cos(spin) + p[2] * Math.sin(spin), z1 = -p[0] * Math.sin(spin) + p[2] * Math.cos(spin);
      const y2 = p[1] * Math.cos(tilt) - z1 * Math.sin(tilt), z2 = p[1] * Math.sin(tilt) + z1 * Math.cos(tilt);
      nodes.push({ v: [x1, y2, z2], adj: [] });
    }
    const edges = [];
    nodes.forEach((a, i) => {
      const near = nodes.map((b, j) => [j, (a.v[0] - b.v[0]) ** 2 + (a.v[1] - b.v[1]) ** 2 + (a.v[2] - b.v[2]) ** 2]).filter(([j]) => j !== i).sort((p, q) => p[1] - q[1]).slice(0, 3);
      for (const [j] of near) if (!a.adj.includes(j)) { a.adj.push(j); nodes[j].adj.push(i); edges.push([i, j]); }
    });
    const proj = (v) => [cx + v[0] * R, cy - v[1] * R];
    const arc = (i, j, n = 10) => {
      const a = nodes[i].v, b = nodes[j].v, out = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n, v = a.map((x, m) => lerp(x, b[m], t)), len = Math.hypot(...v), lift = 1 + 0.012 * Math.sin(Math.PI * t);
        out.push(v.map((x) => (x / len) * lift));
      }
      return out;
    };
    const linkW = (z) => R * (0.006 + 0.009 * clamp((z + 1) / 2, 0, 1));
    const haze = (z) => clamp(0.55 - z * 0.5, 0, 0.85);

    // the ring, back half first
    const ringPts = (from, to) => {
      const pts = [];
      for (let k = 0; k <= 80; k++) {
        const a = lerp(from, to, k / 80), v = [Math.cos(a) * 1.32, 0, Math.sin(a) * 1.32];
        const y = v[1] * Math.cos(0.32) - v[2] * Math.sin(0.32), z = v[1] * Math.sin(0.32) + v[2] * Math.cos(0.32);
        const x = v[0] * Math.cos(0.2) - y * Math.sin(0.2), y2 = v[0] * Math.sin(0.2) + y * Math.cos(0.2);
        pts.push([cx + x * R, cy - y2 * R, R * 0.05 * (0.8 + 0.2 * (z + 1.32) / 2.64), z]);
      }
      return pts;
    };
    const halo = c.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.35);
    halo.addColorStop(0, rgba(tone(K.light ? 0.6 : 0.5), K.light ? 0.0 : 0.1)); halo.addColorStop(1, rgba(tone(0.5), 0));
    c.fillStyle = halo; c.fillRect(0, 0, W, H);
    tube(c, ringPts(Math.PI, TAU).map((p) => p.slice(0, 3)), { chrome: 0.65, ribs: 0.9, ribW: 1.36, haze: 0.45 });

    const limb = c.createRadialGradient(cx, cy, R * 0.82, cx, cy, R * 1.02);
    limb.addColorStop(0, rgba(tone(0.5), 0)); limb.addColorStop(0.85, rgba(mix(tone(0.6), K.phosphor, 0.15), K.light ? 0.1 : 0.07)); limb.addColorStop(1, rgba(tone(0.5), 0));
    c.fillStyle = limb; c.beginPath(); c.arc(cx, cy, R * 1.02, 0, TAU); c.fill();
    // back of the globe: hairlines
    for (const [i, j] of edges) {
      if (nodes[i].v[2] > 0 && nodes[j].v[2] > 0) continue;
      const pts = arc(i, j).map(proj);
      c.strokeStyle = rgba(tone(K.light ? 0.36 : 0.5, 0.5, 0.55)); c.lineWidth = K.dpr * 0.8;
      c.beginPath(); pts.forEach((p, k) => (k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
    }
    // front: chrome links, nodes as dies on knuckles, nearest last
    const front = edges.filter(([i, j]) => nodes[i].v[2] > 0 || nodes[j].v[2] > 0)
      .map(([i, j]) => ({ i, j, z: (nodes[i].v[2] + nodes[j].v[2]) / 2 })).sort((a, b) => a.z - b.z);
    for (const e of front) {
      const pts = arc(e.i, e.j).map((v) => { const [x, y] = proj(v); return [x, y, linkW(v[2])]; });
      tube(c, pts, { chrome: 0.75, ribs: linkW(e.z) > 3.5 * K.dpr ? 1.4 : 0, ribW: 1.35, haze: haze(e.z) });
    }
    nodes.forEach((n) => {
      if (n.v[2] < -0.05) return;
      const [x, y] = proj(n.v), s = linkW(n.v[2]) * 2.1;
      knuckle(c, x, y, s, { chrome: 0.6, haze: haze(n.v[2]) });
    });

    // a few jobs, each a walk across the front
    const paths = [];
    const used = new Set();
    for (let tries = 0; paths.length < 3 && tries < 60; tries++) {
      let i = Math.floor(r() * N);
      if (nodes[i].v[2] < 0.35 || used.has(i)) continue;
      const walk = [i];
      for (let h = 0; h < 5; h++) {
        const next = nodes[i].adj.filter((j) => nodes[j].v[2] > 0.2 && !walk.includes(j));
        if (!next.length) break;
        i = next[Math.floor(r() * next.length)]; walk.push(i);
      }
      if (walk.length < 4) continue;
      walk.forEach((k) => used.add(k));
      paths.push(walk);
    }
    const tracks = paths.map((walk) => {
      const pts = [];
      for (let k = 0; k < walk.length - 1; k++) arc(walk[k], walk[k + 1], 12).forEach((v, m) => { if (m || !k) pts.push(proj(v)); });
      vein(c, pts, Math.max(1.2 * K.dpr, R * 0.006), 0.9);
      const [ex, ey] = proj(nodes[walk[walk.length - 1]].v), [sx, sy0] = proj(nodes[walk[0]].v);
      glow(c, ex, ey, R * 0.05, 0.9); glow(c, sx, sy0, R * 0.03, 0.6);
      return track(pts);
    });

    tube(c, ringPts(0, Math.PI).map((p) => p.slice(0, 3)), { chrome: 0.65, ribs: 0.9, ribW: 1.36 });

    return (o, t) => tracks.forEach((tr, k) => pulse(o, tr, ((t * 0.09 + k * 0.37) % 1.2) * tr.len, tr.len * 0.18, Math.max(1.6 * K.dpr, R * 0.009)));
  };

  // A rotorelief in bone and chrome: eccentric rings whose centres circle the middle, so they seem to turn into depth.
  PIECES.rotor = (c, W, H, r) => {
    const wide = W > H * 1.1;
    const cx = wide ? 0.68 * W : 0.5 * W, cy = wide ? 0.46 * H : 0.4 * H;
    const R = wide ? Math.min(0.4 * H, 0.27 * W) : Math.min(0.44 * W, 0.28 * H);
    const rings = 8, w = (R / rings) * 0.56;
    // Each ring is painted once; turning the plate only moves them, and light is fixed to the screen, so that is exact.
    const sprites = Array.from({ length: rings }, (_, k) => {
      const t = k / rings, rr = R * (1 - t * 0.9), half = Math.ceil(rr + w * 1.2), cv = document.createElement("canvas");
      cv.width = cv.height = half * 2;
      const pts = [];
      for (let a = 0; a <= 96; a++) { const th = (a / 96) * TAU; pts.push([half + Math.cos(th) * rr, half + Math.sin(th) * rr, w * (1 - 0.3 * t)]); }
      tube(cv.getContext("2d"), pts, { chrome: 0.3 + 0.55 * t, ribs: k % 2 ? 0 : 1.15, ribW: 1.24 });
      return { cv, half, off: R * 0.34 * t };
    });
    const draw = (ctx, phase) => {
      ctx.fillStyle = rgba(K.ground); ctx.beginPath(); ctx.arc(cx, cy, R * 1.05, 0, TAU); ctx.fill();
      let x = cx, y = cy;
      for (const s of sprites) { x = cx + Math.cos(phase) * s.off; y = cy + Math.sin(phase) * s.off; ctx.drawImage(s.cv, x - s.half, y - s.half); }
      glow(ctx, x + Math.cos(phase) * R * 0.04, y + Math.sin(phase) * R * 0.04, R * 0.1, 0.95);
    };
    const halo = c.createRadialGradient(cx, cy, R, cx, cy, R * 1.5);
    halo.addColorStop(0, rgba(tone(0.5), K.light ? 0 : 0.08)); halo.addColorStop(1, rgba(tone(0.5), 0));
    c.fillStyle = halo; c.fillRect(0, 0, W, H);
    const still = r() * TAU;
    draw(c, still);
    return (o, t) => draw(o, still + t * 0.4);
  };

  // Seahorse valley, the cleft between the Mandelbrot set's body and its head, where spirals curl into spirals
  // all the way down. Drawn once, at half resolution, in bone by night and in ink by day, gold where the curls are tightest.
  PIECES.seahorse = (c, W, H, r) => {
    const s = 1, w = Math.ceil(W / s), h = Math.ceil(H / s), img = c.createImageData(w, h), px = img.data;
    const cx = -0.7436 + (r() - 0.5) * 0.0004, cy = 0.1318 + (r() - 0.5) * 0.0004, span = 0.0105, max = 420;
    const ink = [34, 38, 48], scale = span / Math.max(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x0 = cx + (i - w / 2) * scale, y0 = cy + (j - h / 2) * scale;
      let x = 0, y = 0, n = 0, x2 = 0, y2 = 0;
      while (x2 + y2 < 256 && n < max) { y = 2 * x * y + y0; x = x2 - y2 + x0; x2 = x * x; y2 = y * y; n++; }
      const k = (j * w + i) * 4;
      let col = K.light ? mix(K.ground, ink, 0.55) : tone(0.62, 0.2); // inside the set: the filaments' own tone, not holes
      if (n < max) {
        const mu = n + 1 - Math.log2(Math.log(x2 + y2) / 2), t = Math.log(mu) / Math.log(max);
        const gold = Math.exp(-(((mu * 0.11) % 1 - 0.5) ** 2) / 0.004) * smooth(0.75, 0.95, t);
        col = K.light ? mix(K.ground, ink, smooth(0.5, 1, t) * 0.9) : tone(smooth(0.6, 0.98, t) * 1.05, 0.2);
        col = mix(col, K.accent, gold * 0.6);
      }
      px[k] = col[0]; px[k + 1] = col[1]; px[k + 2] = col[2]; px[k + 3] = 255;
    }
    const tmp = document.createElement("canvas"); tmp.width = w; tmp.height = h; tmp.getContext("2d").putImageData(img, 0, 0);
    c.filter = `blur(${0.5 * K.dpr}px)`; c.drawImage(tmp, 0, 0, W, H); c.filter = "none"; // the edges fade into the page in CSS
    return null;
  };

  /* ---------------------------------------------------------------- painting, and the little that moves */
  let running = false, last = 0;
  const state = plates.map((cv) => ({ cv, piece: cv.dataset.piece, seed: Number(cv.dataset.seed || 1), base: null, overlay: null, seen: false, width: 0 }));

  function paint(p) {
    const fn = PIECES[p.piece];
    if (!fn) return;
    const box = p.cv.getBoundingClientRect(), dpr = Math.min(1.5, devicePixelRatio || 1);
    const W = Math.max(2, Math.round(box.width * dpr)), H = Math.max(2, Math.round(box.height * dpr));
    readColours(dpr); stopCache.clear();
    const base = document.createElement("canvas"); base.width = W; base.height = H;
    const overlay = fn(base.getContext("2d"), W, H, rng(p.seed));
    p.base = base; p.overlay = reduceMotion ? null : overlay; p.width = box.width;
    p.cv.width = W; p.cv.height = H;
    p.cv.getContext("2d").drawImage(base, 0, 0);
  }

  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    const p = state.find((s) => s.cv === e.target);
    p.seen = e.isIntersecting;
    if (p.seen && !p.base) paint(p);
    if (p.seen) wake();
  }), { rootMargin: "200px 0px" });
  state.forEach((p) => io.observe(p.cv));
  signal.addEventListener("abort", () => { io.disconnect(); mo.disconnect(); running = false; });

  function frame(now) {
    const live = state.filter((p) => p.seen && p.overlay);
    if (!live.length || document.hidden || signal.aborted) { running = false; return; }
    if (now - last > 66) {
      last = now;
      for (const p of live) {
        const c = p.cv.getContext("2d");
        c.drawImage(p.base, 0, 0);
        c.save(); p.overlay(c, now / 1000); c.restore();
      }
    }
    requestAnimationFrame(frame);
  }
  function wake() { if (!running && !reduceMotion) { running = true; requestAnimationFrame(frame); } }
  document.addEventListener("visibilitychange", wake, { signal });

  const repaint = () => state.forEach((p) => { if (p.base) { p.base = null; if (p.seen) paint(p); } });
  const mo = new MutationObserver(repaint);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-phase"] });
  document.addEventListener("tlonix:redraw", repaint, { signal }); // the canvases came back empty (theme.js)
  let resizeTimer;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => state.forEach((p) => { if (p.base && Math.abs(p.cv.getBoundingClientRect().width - p.width) > 1) { p.base = null; if (p.seen) paint(p); } }), 250);
  }, { signal });
});
