// Drawn studies: placeholders for Worlds that are not painted yet, made here in the browser.
// One manner for all of them, the manner of the sky above: lines of light on a dark ground,
// aerial perspective, the light of the visitor's hour. Nothing here pretends to be a painting.
//   <canvas class="scene" data-scene="lake" data-seed="3"></canvas>
(function scenes() {
  const cvs = $$("canvas.scene");
  if (!cvs.length) return;

  /* ---------------------------------------------------------------- the light of the hour */
  const PAL = {
    night: { top: [5, 7, 15], low: [16, 20, 38], ground: [4, 5, 9], line: [200, 212, 240], glow: [96, 116, 180], stars: 1, lit: 0.22 },
    dawn: { top: [16, 20, 40], low: [104, 80, 104], ground: [10, 10, 20], line: [232, 222, 236], glow: [247, 176, 150], stars: 0.35, lit: 0.12 },
    day: { top: [22, 46, 78], low: [100, 128, 160], ground: [14, 24, 38], line: [234, 240, 248], glow: [214, 228, 244], stars: 0.1, lit: 0.03 },
    dusk: { top: [13, 13, 34], low: [92, 54, 72], ground: [10, 8, 16], line: [236, 218, 218], glow: [247, 147, 26], stars: 0.5, lit: 0.16 },
  };
  const pal = () => PAL[document.documentElement.dataset.phase] || PAL.night;
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mixc = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  function rng(seed) { let a = seed * 2654435761 >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function noise1(seed) {
    const r = rng(seed), v = Array.from({ length: 512 }, r);
    return (x) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return v[i & 511] * (1 - s) + v[(i + 1) & 511] * s; };
  }
  const fbm1 = (n, x, o = 5) => { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { s += a * n(x * f + i * 17.3); t += a; a *= 0.5; f *= 2.07; } return s / t; };

  function sky(c, W, H, P, hy, r, gx = 0.5) {
    const g = c.createLinearGradient(0, 0, 0, hy);
    g.addColorStop(0, rgba(P.top, 1)); g.addColorStop(1, rgba(P.low, 1));
    c.fillStyle = g; c.fillRect(0, 0, W, hy + 1);
    const rg = c.createRadialGradient(W * gx, hy, 0, W * gx, hy, Math.max(W, H) * 0.6);
    rg.addColorStop(0, rgba(P.glow, 0.22)); rg.addColorStop(1, rgba(P.glow, 0));
    c.fillStyle = rg; c.fillRect(0, 0, W, hy + 1);
    const n = Math.round(W * hy / 2400 * P.stars);
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() ** 1.4 * hy * 0.95, m = r();
      c.fillStyle = rgba([236, 240, 255], (0.15 + 0.7 * m ** 3) * Math.min(1, (hy - y) / (hy * 0.3)));
      const s = m > 0.97 ? 1.4 : m > 0.8 ? 1 : 0.6; c.fillRect(x, y, s, s);
    }
  }

  /* ---------------------------------------------------------------- W·06 lake of stars */
  function lake(c, W, H, P, r, seed) {
    const hy = H * 0.62;
    sky(c, W, H, P, hy, r, 0.35 + r() * 0.3);
    const N = 7;
    for (let i = 0; i < N; i++) {
      const d = i / (N - 1), n = noise1(seed * 31 + i), amp = H * (0.46 - 0.36 * d), f = (1.6 + i * 0.8) / W;
      const off = r() * 100, ys = [];
      for (let x = 0; x <= W; x += 2) {
        const v = fbm1(n, x * f + off, 6), ridged = 1 - Math.abs(2 * v - 1);
        ys.push(hy - amp * Math.max(0.04, (0.5 * v + 0.5 * ridged ** 3) * 1.5 - 0.35));
      }
      c.beginPath(); c.moveTo(0, hy);
      ys.forEach((y, k) => c.lineTo(k * 2, y)); c.lineTo(W, hy); c.closePath();
      c.fillStyle = rgba(mixc(P.low, P.ground, 0.35 + 0.65 * d), 1); c.fill();
      c.save(); c.clip();
      for (let h = 1; h <= 5; h++) { // engraved contours beneath each crest
        c.beginPath(); ys.forEach((y, k) => (k ? c.lineTo(k * 2, y + h * (4 + 5 * d)) : c.moveTo(0, y + h * (4 + 5 * d))));
        c.strokeStyle = rgba(P.line, (0.05 + 0.08 * d) * (1 - h / 6)); c.lineWidth = 0.6; c.stroke();
      }
      c.restore();
      c.beginPath(); ys.forEach((y, k) => (k ? c.lineTo(k * 2, y) : c.moveTo(0, y)));
      c.strokeStyle = rgba(P.line, 0.1 + 0.42 * d ** 1.4); c.lineWidth = 0.8 + 0.4 * d; c.stroke();
    }
    // the water: the world above, mirrored, broken by slow ripples
    const dpr = c.getTransform().a, src = c.canvas;
    for (let y = 0; y < H - hy; y += 2) {
      const k = y / (H - hy), sx = Math.sin(y * 0.35 + seed) * (1 + 6 * k) + Math.sin(y * 0.09) * 2 * k;
      c.globalAlpha = 0.55 * (1 - k) ** 1.3;
      c.drawImage(src, 0, Math.max(0, hy - y - 2) * dpr, W * dpr, 2 * dpr, sx, hy + y, W, 2);
    }
    c.globalAlpha = 1;
    const wg = c.createLinearGradient(0, hy, 0, H);
    wg.addColorStop(0, rgba(P.ground, 0.15)); wg.addColorStop(1, rgba(P.ground, 0.85));
    c.fillStyle = wg; c.fillRect(0, hy, W, H - hy);
    c.fillStyle = rgba(P.line, 0.35); c.fillRect(0, hy, W, 0.7);
    for (let i = 0; i < 26; i++) { const y = hy + (H - hy) * r() ** 1.6, x = r() * W, w = 10 + r() * 60 * (1 + (y - hy) / 60); c.fillStyle = rgba(P.line, 0.04 + 0.08 * r()); c.fillRect(x, y, w, 0.6); }
  }

  /* ---------------------------------------------------------------- W·07 a grey Arctic town, through a frosted window */
  function town(c, W, H, P, r) {
    const hy = H * 0.66, grey = mixc(P.low, [88, 92, 100], 0.65), greyTop = mixc(P.top, [52, 56, 64], 0.55);
    const g = c.createLinearGradient(0, 0, 0, hy); g.addColorStop(0, rgba(greyTop, 1)); g.addColorStop(1, rgba(grey, 1));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    const sg = c.createLinearGradient(0, hy, 0, H); sg.addColorStop(0, rgba(mixc(grey, [150, 156, 166], 0.25), 1)); sg.addColorStop(1, rgba(mixc(grey, P.ground, 0.4), 1));
    c.fillStyle = sg; c.fillRect(0, hy, W, H - hy);
    // stacks first, their smoke leaning with the wind
    for (let s = 0; s < 3; s++) {
      const x = W * (0.12 + 0.3 * s + r() * 0.12), top = hy - H * (0.32 + r() * 0.12), w = 3 + r() * 3;
      c.fillStyle = rgba(mixc(grey, P.ground, 0.35), 1); c.fillRect(x, top, w, hy - top);
      for (let p = 0; p < 9; p++) { const px = x + p * p * 3.2 + p * 6, py = top - p * 5 - r() * 4, rr = 6 + p * 4; const sm = c.createRadialGradient(px, py, 0, px, py, rr); sm.addColorStop(0, rgba(mixc(grey, [200, 204, 210], 0.3), 0.22 * (1 - p / 9))); sm.addColorStop(1, rgba(grey, 0)); c.fillStyle = sm; c.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
    }
    // three rows of slab blocks, the far ones lost in the haze
    for (let row = 0; row < 3; row++) {
      const d = row / 2, base = hy + row * H * 0.035, col = mixc(grey, P.ground, 0.18 + 0.5 * d);
      let x = -r() * 40;
      while (x < W) {
        const bw = W * (0.07 + r() * 0.12), bh = H * (0.1 + r() * 0.12) * (1 - 0.2 * d), top = base - bh;
        c.fillStyle = rgba(col, 1); c.fillRect(x, top, bw, bh);
        c.fillStyle = rgba(P.line, 0.06 + 0.1 * d); c.fillRect(x, top, bw, 0.8);
        const ww = 2 + d * 1.6, wh = 2.6 + d * 2, gapx = ww * 2.6, gapy = wh * 2.4;
        for (let wy = top + gapy * 0.8; wy < base - gapy * 0.6; wy += gapy) for (let wx = x + gapx * 0.6; wx < x + bw - gapx * 0.4; wx += gapx) {
          const lit = r() < P.lit + 0.04 * d;
          c.fillStyle = lit ? `rgba(247,178,96,${0.5 + 0.4 * r()})` : rgba(mixc(col, P.ground, 0.4), 0.9);
          c.fillRect(wx, wy, ww, wh);
        }
        x += bw + W * (0.01 + r() * 0.04);
      }
    }
    // the heating main on its stilts, the town's long grey line
    const py = hy + H * 0.12;
    c.strokeStyle = rgba(P.line, 0.28); c.lineWidth = 1.4; c.beginPath(); c.moveTo(0, py); c.lineTo(W, py - 6); c.stroke();
    for (let x = 8; x < W; x += 34) { c.beginPath(); c.moveTo(x, py - (x / W) * 6); c.lineTo(x, py - (x / W) * 6 + 12); c.lineWidth = 0.8; c.stroke(); }
    // the window: frame, mullions, frost growing in from the corners
    const fw = Math.max(8, W * 0.022);
    c.fillStyle = rgba(P.ground, 1);
    c.fillRect(0, 0, W, fw); c.fillRect(0, H - fw, W, fw); c.fillRect(0, 0, fw, H); c.fillRect(W - fw, 0, fw, H); c.fillRect(W * 0.5 - fw / 2, 0, fw, H); c.fillRect(0, H * 0.34 - fw / 2, W, fw * 0.8);
    for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H], [W * 0.5, H], [W * 0.5, 0]]) {
      const fr = c.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * 0.42);
      fr.addColorStop(0, "rgba(226,232,240,0.34)"); fr.addColorStop(0.5, "rgba(226,232,240,0.08)"); fr.addColorStop(1, "rgba(226,232,240,0)");
      c.fillStyle = fr; c.fillRect(0, 0, W, H);
    }
    for (let i = 0; i < 900; i++) { // ice crystals, densest at the edges
      const e = r(), x = r() < 0.5 ? (r() < 0.5 ? e ** 3 * W * 0.25 : W - e ** 3 * W * 0.25) : r() * W, y = r() < 0.5 ? r() * H : (r() < 0.5 ? e ** 3 * H * 0.3 : H - e ** 3 * H * 0.3);
      c.fillStyle = `rgba(232,238,246,${0.05 + 0.18 * r()})`; c.fillRect(x, y, 0.8, 0.8);
    }
  }
  function townSnow(c, W, H, st, t) {
    if (!st.flakes) { const r = rng(7); st.flakes = Array.from({ length: Math.round(W * H / 2600) }, () => ({ x: r() * W, y: r() * H, s: 0.5 + r() * 1.5, v: 8 + r() * 16, ph: r() * 6 })); }
    for (const f of st.flakes) {
      const y = (f.y + t * f.v) % H, x = (f.x + Math.sin(t * 0.4 + f.ph) * 6 + t * 3) % W;
      c.fillStyle = `rgba(236,240,248,${0.25 + 0.35 * (f.s / 2)})`; c.fillRect(x, y, f.s, f.s);
    }
  }

  /* ---------------------------------------------------------------- W·04 the biomechanical cathedral */
  function cathedral(c, W, H, P, r) {
    c.fillStyle = rgba(mixc(P.ground, P.top, 0.5), 1); c.fillRect(0, 0, W, H);
    const vx = W * 0.5, vy = H * 0.58;
    const fog = c.createRadialGradient(vx, vy, 0, vx, vy, Math.max(W, H) * 0.55);
    fog.addColorStop(0, rgba(P.glow, 0.34)); fog.addColorStop(0.25, rgba(mixc(P.glow, P.low, 0.5), 0.12)); fog.addColorStop(1, rgba(P.low, 0));
    c.fillStyle = fog; c.fillRect(0, 0, W, H);
    const N = 16, S = Math.max(W, H * 1.4);
    let prev = null;
    for (let k = N; k >= 0; k--) {
      const s = 1 / (1 + k * 0.42), a = 0.08 + 0.55 * (1 - k / N) ** 1.6;
      const hw = S * 0.36 * s, floor = vy + H * 0.62 * s, pier = H * 0.5 * s, apex = H * 0.42 * s;
      const L = vx - hw, R = vx + hw, spring = floor - pier;
      // a pointed arch, ribbed three times; vertebrae along the outermost rib
      for (let rib = 0; rib < 3; rib++) {
        const inset = rib * 5 * s * (S / 900);
        c.beginPath();
        c.moveTo(L + inset, floor); c.lineTo(L + inset, spring);
        c.quadraticCurveTo(L + inset, spring - apex * 0.8, vx, spring - apex + inset * 0.6);
        c.quadraticCurveTo(R - inset, spring - apex * 0.8, R - inset, spring); c.lineTo(R - inset, floor);
        c.strokeStyle = rgba(P.line, a * (1 - rib * 0.28)); c.lineWidth = Math.max(0.5, 1.5 * s * (S / 900) * (1 - rib * 0.3)); c.stroke();
      }
      const bones = 22;
      for (let b = 1; b < bones; b++) {
        const u = b / bones, side = u < 0.5 ? -1 : 1, w = side < 0 ? u * 2 : (1 - u) * 2;
        let x, y;
        if (w < 0.45) { x = vx + side * hw; y = floor - (pier * w) / 0.45; }
        else { const q = (w - 0.45) / 0.55, x0 = vx + side * hw, y0 = spring, cx = x0, cy = spring - apex * 0.8, x1 = vx, y1 = spring - apex; x = (1 - q) ** 2 * x0 + 2 * (1 - q) * q * cx + q * q * x1; y = (1 - q) ** 2 * y0 + 2 * (1 - q) * q * cy + q * q * y1; }
        const rr = 2.6 * s * (S / 900);
        c.beginPath(); c.ellipse(x, y, rr * 1.6, rr, side * 0.3, 0, TAU); c.strokeStyle = rgba(P.line, a * 0.7); c.lineWidth = Math.max(0.4, 0.8 * s); c.stroke();
      }
      if (prev) { // tendons between this arch and the nearer one
        c.strokeStyle = rgba(P.line, a * 0.35); c.lineWidth = 0.6; c.beginPath();
        for (const [ax, ay, bx, by] of [[L, floor, prev.L, prev.floor], [R, floor, prev.R, prev.floor], [L, spring, prev.L, prev.spring], [R, spring, prev.R, prev.spring], [vx, spring - apex, vx, prev.spring - prev.apex]]) { c.moveTo(ax, ay); c.lineTo(bx, by); }
        c.stroke();
        c.beginPath(); c.moveTo(prev.L, prev.floor); c.lineTo(prev.R, prev.floor); c.strokeStyle = rgba(P.line, a * 0.25); c.stroke();
      }
      prev = { L, R, floor, spring, apex };
    }
    const door = c.createRadialGradient(vx, vy, 0, vx, vy, H * 0.06);
    door.addColorStop(0, rgba([255, 236, 210], 0.55)); door.addColorStop(1, rgba(P.glow, 0));
    c.fillStyle = door; c.fillRect(vx - H * 0.1, vy - H * 0.1, H * 0.2, H * 0.2);
  }

  /* ---------------------------------------------------------------- W·05 the desert, and a door standing in it */
  function desert(c, W, H, P, r, seed) {
    const hy = H * 0.56;
    sky(c, W, H, P, hy, r, 0.72);
    c.fillStyle = rgba(mixc(P.low, P.ground, 0.55), 1); c.fillRect(0, hy, W, H - hy);
    const disc = { x: W * 0.24, y: hy - H * 0.14, r: Math.min(W, H) * 0.07 };
    const dg = c.createRadialGradient(disc.x, disc.y, disc.r * 0.6, disc.x, disc.y, disc.r * 3);
    dg.addColorStop(0, rgba(P.glow, 0.2)); dg.addColorStop(1, rgba(P.glow, 0)); c.fillStyle = dg; c.fillRect(0, 0, W, hy);
    c.beginPath(); c.arc(disc.x, disc.y, disc.r, 0, TAU); c.strokeStyle = rgba(P.line, 0.5); c.lineWidth = 0.8; c.stroke();
    const n = noise1(seed * 7 + 1), L = 70;
    for (let i = 0; i < L; i++) { // dunes, as contour lines, denser toward the horizon
      const k = i / L, y0 = hy + (H - hy) * k ** 1.7, amp = 3 + 34 * k ** 1.5;
      c.beginPath();
      for (let x = 0; x <= W; x += 3) { const y = y0 + amp * (fbm1(n, x / W * (2.5 + k * 2) + i * 0.045, 4) - 0.5) * 2; x ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.strokeStyle = rgba(P.line, 0.05 + 0.22 * k); c.lineWidth = 0.5 + 0.5 * k; c.stroke();
    }
    // the door, its long shadow, and what is on the other side
    const dw = Math.max(26, W * 0.05), dh = dw * 2.1, dx = W * 0.64, dy = hy + (H - hy) * 0.34;
    c.beginPath(); c.moveTo(dx, dy); c.lineTo(dx + dw, dy); c.lineTo(dx - dw * 4.2, dy + dh * 0.32); c.lineTo(dx - dw * 5.2, dy + dh * 0.32); c.closePath();
    c.fillStyle = rgba(P.ground, 0.55); c.fill();
    const other = PAL[document.documentElement.dataset.phase === "night" ? "day" : "night"];
    const og = c.createLinearGradient(0, dy - dh, 0, dy); og.addColorStop(0, rgba(other.top, 1)); og.addColorStop(1, rgba(other.low, 1));
    c.fillStyle = og; c.fillRect(dx, dy - dh, dw, dh);
    for (let i = 0; i < 40 * other.stars; i++) { c.fillStyle = `rgba(240,244,255,${0.3 + 0.6 * r()})`; c.fillRect(dx + r() * dw, dy - dh + r() * dh * 0.8, 0.8, 0.8); }
    c.strokeStyle = rgba(P.line, 0.75); c.lineWidth = 1.2; c.strokeRect(dx, dy - dh, dw, dh);
    // and one soft clock, slipping over the frame
    const cr = dw * 0.32, ccx = dx + dw - cr * 0.3, ccy = dy - dh - cr * 0.55;
    c.beginPath();
    for (let a = 0; a <= 64; a++) { const th = (a / 64) * TAU; let x = ccx + cr * Math.cos(th), y = ccy + cr * Math.sin(th); if (x > dx + dw) { y += (x - dx - dw) * 2.4 + Math.max(0, y - ccy) * 1.2; x = dx + dw + (x - dx - dw) * 0.4; } a ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.strokeStyle = rgba(P.line, 0.6); c.lineWidth = 0.9; c.stroke();
    c.beginPath(); c.moveTo(ccx, ccy); c.lineTo(ccx - cr * 0.5, ccy - cr * 0.3); c.moveTo(ccx, ccy); c.lineTo(ccx + cr * 0.15, ccy + cr * 0.62); c.stroke();
  }

  /* ---------------------------------------------------------------- W·02 the molecule garden */
  function garden(c, W, H, P, r) {
    const hy = H * 0.74;
    sky(c, W, H, P, hy, r, 0.5);
    const gg = c.createLinearGradient(0, hy, 0, H); gg.addColorStop(0, rgba(mixc(P.low, P.ground, 0.5), 1)); gg.addColorStop(1, rgba(P.ground, 1));
    c.fillStyle = gg; c.fillRect(0, hy, W, H - hy);
    const node = (x, y, rr, warm) => { const gl = c.createRadialGradient(x, y, 0, x, y, rr * 5); const col = warm ? [247, 147, 26] : P.line; gl.addColorStop(0, rgba(col, 0.45)); gl.addColorStop(1, rgba(col, 0)); c.fillStyle = gl; c.fillRect(x - rr * 5, y - rr * 5, rr * 10, rr * 10); c.fillStyle = rgba(col, 0.9); c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill(); };
    const stems = Math.round(10 + W / 70);
    for (let i = 0; i < stems; i++) {
      const d = r(), x0 = W * (0.04 + 0.92 * r()), y0 = hy + (H - hy) * d * 0.8, h = H * (0.2 + 0.42 * r()) * (0.6 + 0.6 * d), bend = (r() - 0.5) * W * 0.08;
      const x1 = x0 + bend, y1 = y0 - h, a = 0.18 + 0.5 * d;
      c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + bend * 0.1, y0 - h * 0.6, x1, y1); c.strokeStyle = rgba(P.line, a * 0.7); c.lineWidth = 0.6 + 0.5 * d; c.stroke();
      // the blossom: one ring, sometimes two or three fused, bonds stopping short of the atoms
      const R = 5 + 9 * d + r() * 4, rot = r() * Math.PI, rings = r() < 0.35 ? 2 : r() < 0.15 ? 3 : 1;
      for (let k = 0; k < rings; k++) {
        const cx = x1 + Math.cos(rot) * R * 1.732 * k, cy = y1 - R + Math.sin(rot) * R * 1.732 * k, pts = [];
        for (let v = 0; v < 6; v++) { const th = rot + Math.PI / 6 + v * Math.PI / 3; pts.push([cx + R * Math.cos(th), cy + R * Math.sin(th)]); }
        c.strokeStyle = rgba(P.line, a); c.lineWidth = 0.7;
        for (let v = 0; v < 6; v++) { const [ax, ay] = pts[v], [bx, by] = pts[(v + 1) % 6], gx = (bx - ax) * 0.16, gy = (by - ay) * 0.16; c.beginPath(); c.moveTo(ax + gx, ay + gy); c.lineTo(bx - gx, by - gy); c.stroke(); }
        pts.forEach(([px, py], v) => node(px, py, 0.6 + 0.6 * d, v === 2 && r() < 0.25));
      }
      for (let b = 0; b < 2; b++) { const q = 0.35 + r() * 0.4, bx = x0 + (x1 - x0) * q, by = y0 - h * q, ex = bx + (r() < 0.5 ? -1 : 1) * R * 1.4, ey = by - R * 0.8; c.beginPath(); c.moveTo(bx, by); c.lineTo(ex, ey); c.strokeStyle = rgba(P.line, a * 0.6); c.stroke(); node(ex, ey, 0.5 + 0.5 * d, false); }
    }
    const mist = c.createLinearGradient(0, hy - H * 0.1, 0, H); mist.addColorStop(0, rgba(P.low, 0)); mist.addColorStop(0.4, rgba(P.low, 0.25)); mist.addColorStop(1, rgba(P.ground, 0.6));
    c.fillStyle = mist; c.fillRect(0, hy - H * 0.1, W, H);
  }

  /* ---------------------------------------------------------------- W·03 the red room: a zigzag floor, curtains, a window onto the sky */
  function redroom(c, W, H, P, r) {
    const deep = [18, 6, 8];
    c.fillStyle = rgba(mixc(P.ground, deep, 0.7), 1); c.fillRect(0, 0, W, H);
    const vx = W * 0.5, vy = H * 0.46, bw = W * 0.34, bh = H * 0.46, bx = vx - bw / 2, by = vy - bh * 0.62, bb = by + bh;
    // curtains: folds on every wall
    c.lineWidth = 0.7;
    for (let i = 0; i <= 40; i++) { const x = bx + (bw * i) / 40; c.beginPath(); for (let y = by; y <= bb; y += 4) { const xx = x + Math.sin(y * 0.05 + i * 1.7) * 2.2; y === by ? c.moveTo(xx, y) : c.lineTo(xx, y); } c.strokeStyle = rgba(mixc(P.line, [240, 120, 110], 0.35), 0.1 + 0.08 * (i % 2)); c.stroke(); }
    for (const side of [-1, 1]) for (let i = 0; i <= 26; i++) {
      const q = i / 26, xn = side < 0 ? 0 + q * bx : W - q * (W - bx - bw), yt = 0 + q * by, yb = H - q * (H - bb);
      c.beginPath(); for (let k = 0; k <= 40; k++) { const t = k / 40, y = yt + (yb - yt) * t, xx = xn + Math.sin(t * 22 + i) * 3 * (1 - q); k ? c.lineTo(xx, y) : c.moveTo(xx, y); }
      c.strokeStyle = rgba(mixc(P.line, [240, 120, 110], 0.35), 0.05 + 0.1 * (1 - q)); c.stroke();
    }
    // the floor, in perspective, zigzag
    // a point on the floor at lateral u and depth z (z = 1 at the back wall, smaller is nearer)
    const fx = (u, z) => vx + (u * bw) / 2 / z, fy = (z) => vy + (bb - vy) / z;
    let z = 1;
    for (let j = 0; z > 0.12; j++, z /= 1.13) {
      const near = Math.min(1, (1 / z - 1) / 6);
      c.beginPath();
      for (let k = 0, u = -6; u <= 6; k++, u += 0.25) { const zz = k & 1 ? z / 1.065 : z, x = fx(u, zz), y = fy(zz); k ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.strokeStyle = rgba(P.line, 0.08 + 0.3 * near); c.lineWidth = 0.6 + 0.8 * near; c.stroke();
    }
    // the window, and through it, the sky of the hour
    const ww = bw * 0.28, wh = bh * 0.34, wx = vx - ww / 2, wy = by + bh * 0.18;
    const sg = c.createLinearGradient(0, wy, 0, wy + wh); sg.addColorStop(0, rgba(P.top, 1)); sg.addColorStop(1, rgba(P.low, 1)); c.fillStyle = sg; c.fillRect(wx, wy, ww, wh);
    for (let i = 0; i < 60 * P.stars; i++) { c.fillStyle = `rgba(240,244,255,${0.3 + 0.6 * r()})`; c.fillRect(wx + r() * ww, wy + r() * wh, 0.8, 0.8); }
    c.strokeStyle = rgba(P.line, 0.6); c.lineWidth = 1; c.strokeRect(wx, wy, ww, wh); c.beginPath(); c.moveTo(vx, wy); c.lineTo(vx, wy + wh); c.stroke();
  }

  /* ---------------------------------------------------------------- W·01 the forest: not drawn on purpose, only its spores and mist */
  function forest(c, W, H, P, r) {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, rgba(mixc(P.top, P.ground, 0.4), 1)); g.addColorStop(1, rgba(mixc(P.ground, [8, 18, 14], 0.5), 1));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 5; i++) { const y = H * (0.45 + i * 0.12), m = c.createLinearGradient(0, y - 30, 0, y + 30); m.addColorStop(0, rgba(P.line, 0)); m.addColorStop(0.5, rgba(P.line, 0.035)); m.addColorStop(1, rgba(P.line, 0)); c.fillStyle = m; c.fillRect(0, y - 30, W, 60); }
  }
  function spores(c, W, H, st, t) {
    if (!st.m) { const r = rng(11); st.m = Array.from({ length: Math.round(W * H / 9000) }, () => ({ x: r() * W, y: H * (0.3 + 0.7 * r()), s: 0.6 + r() * 1.6, ph: r() * 6, sp: 0.2 + r() * 0.5 })); }
    for (const m of st.m) {
      const x = m.x + Math.sin(t * m.sp * 0.3 + m.ph) * 14, y = m.y - ((t * 4 * m.sp) % (H * 0.4)) + Math.cos(t * m.sp + m.ph) * 5, a = 0.35 + 0.35 * Math.sin(t * m.sp * 2 + m.ph);
      const gl = c.createRadialGradient(x, y, 0, x, y, m.s * 5); gl.addColorStop(0, `rgba(214,240,190,${0.4 * a})`); gl.addColorStop(1, "rgba(214,240,190,0)");
      c.fillStyle = gl; c.fillRect(x - m.s * 5, y - m.s * 5, m.s * 10, m.s * 10);
    }
  }

  const PAINT = { lake, town, cathedral, desert, garden, redroom, forest };
  const ANIM = { town: townSnow, forest: spores };

  /* ---------------------------------------------------------------- drawing: once, when first seen; the living ones only while on screen */
  function setup(cv) {
    const kind = cv.dataset.scene, seed = +(cv.dataset.seed || 1), st = {};
    let W = 0, H = 0, dpr = 1, base = null, phase = "";
    function draw() {
      const rect = cv.getBoundingClientRect();
      if (!rect.width) return;
      dpr = Math.min(devicePixelRatio || 1, 1.75); W = rect.width; H = rect.height; phase = document.documentElement.dataset.phase;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      PAINT[kind]?.(c, W, H, pal(), rng(seed), seed);
      if (ANIM[kind]) { base = document.createElement("canvas"); base.width = cv.width; base.height = cv.height; base.getContext("2d").drawImage(cv, 0, 0); st.flakes = st.m = null; frame(performance.now()); }
    }
    let running = false, last = 0;
    function frame(now) {
      if (!base) return;
      const c = cv.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(base, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      ANIM[kind](c, W, H, st, reduceMotion ? 0 : now / 1000);
    }
    function loop(now) { if (!running) return; requestAnimationFrame(loop); if (now - last < 50) return; last = now; frame(now); }
    let drawn = false;
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !drawn) { drawn = true; draw(); }
      running = e.isIntersecting && !!ANIM[kind] && !reduceMotion;
      if (running) requestAnimationFrame(loop);
    }, { rootMargin: "200px 0px" }).observe(cv);
    let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (drawn && Math.abs(cv.getBoundingClientRect().width - W) > 2) draw(); }, 200); });
    // the hour turns: redraw in the new light
    new MutationObserver(() => { if (drawn && document.documentElement.dataset.phase !== phase) draw(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-phase"] });
  }
  cvs.forEach(setup);
})();
