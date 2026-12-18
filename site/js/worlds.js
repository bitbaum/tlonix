// Worlds: landscapes drawn beneath the real sky and lit by it, each in code, in this browser.
//
// The seam: TlonixWorlds.mount(canvas) returns a World player for one canvas; the page (below) never draws.
//   const w = TlonixWorlds.mount(canvas);
//   w.set("lake"); w.state(skyState); w.resize(); w.frame(seconds); w.safe() -> [[x, y], ...]; w.stop();
// skyState is the detail of the sky's "sky:state" event (js/sky.js): light, sun, moon, weather and its canvases.
// A future engine (one shader per World, shared with the desktop) replaces this object and nothing else.
const TlonixWorlds = (() => {
  const ids = ["lake", "cathedral", "forest"]; // the garden and the forking paths wait for the shader versions
  function mount(canvas, { dprMax = 1.5 } = {}) {
    let W = 0, H = 0, dpr = 1, hy = 0, port = false, st = null, L = null, current = null, cache = null;
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const rgba = (c, a = 1) => `rgba(${c.map((v) => Math.round(v)).join(",")},${a})`;
    const hex = (h) => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(h.trim()); return m ? m.slice(1).map((x) => parseInt(x, 16)) : [232, 192, 122]; };
    const rand = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    // smooth 1-D noise for ridgelines
    const noise1 = (seed) => { const r = rand(seed), v = Array.from({ length: 256 }, r); return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return v[i & 255] * (1 - u) + v[(i + 1) & 255] * u; }; };
    const ridge = (seed) => { const n = noise1(seed); return (x) => 0.55 * n(x) + 0.3 * n(x * 2.3 + 17) + 0.15 * n(x * 5.1 + 41); };

    function light(s) {
      const css = getComputedStyle(document.documentElement);
      const n = s.day ? 0 : s.dark, tw = s.day ? 0 : Math.max(0, 1 - Math.abs(s.sunAlt + 4) / 8);
      const fog = { fog: 0.6, snow: 0.35, rain: 0.3, cloudy: 0.25, thin: 0.1 }[s.weather] || 0;
      let hor = mix([196, 210, 226], [17, 21, 35], n);
      hor = mix(hor, [206, 132, 104], tw * 0.45);
      const near = mix([48, 56, 62], [4, 5, 9], n);
      const rim = s.day ? [255, 246, 228] : mix([255, 170, 120], [160, 182, 232], Math.min(1, s.dark * 1.4));
      const rimA = s.day ? 0.3 : Math.max(tw * 0.6, s.moonFrac * 0.3 * n);
      return { n, tw, fog, hor, near, rim, rimA, sunX: Math.min(1.2, Math.max(-0.2, s.sunX)), acc: hex(css.getPropertyValue("--accent")), pho: hex(css.getPropertyValue("--phosphor")) };
    }
    // aerial perspective: the farther, the more the land becomes the horizon's colour
    const far = (k) => mix(L.near, L.hor, Math.min(0.92, k * (0.75 + L.fog * 0.5)));

    const WORLDS = {
      // still water that holds the real sky: the sky's own canvases, mirrored, rippled and darkened
      lake: {
        horizon: [0.62, 0.44], safe: { land: [[0.06, 0.13], [0.6, 0.13]], port: [[0.06, 0.11], [0.06, 0.24]] },
        under(c, t) {
          if (!st?.canvases) return;
          const deep = H - hy, band = 3;
          for (const cv of st.canvases) {
            const k = cv.width / (W + 2 * st.bleed);
            for (let y = hy; y < H; y += band) {
              const d = (y - hy) / deep, src = 2 * hy - y - band;
              if (src < -st.bleed) break;
              const amp = 0.4 + d * d * 6, off = reduceMotion ? 0 : Math.sin(y * 0.11 + t * 1.1) * amp + Math.sin(y * 0.037 - t * 0.6) * amp * 0.6;
              c.drawImage(cv, 0, (src + st.bleed) * k, cv.width, band * k, -st.bleed + off, y, W + 2 * st.bleed, band + 0.6);
            }
          }
          if (st.moonCv && st.moonAt) { // the moon on the water, stretched by the ripples
            const m = st.moonAt, ry = 2 * hy - m.y;
            if (ry > hy && ry < H) { c.save(); c.globalAlpha = 0.55; c.translate(m.x, ry); c.scale(1, -1.25); c.drawImage(st.moonCv, -m.r, -m.r, m.r * 2, m.r * 2); c.restore(); }
          }
        },
        static(c) {
          const deep = H - hy, g = c.createLinearGradient(0, hy, 0, H);
          g.addColorStop(0, rgba(L.hor, 0.18 + L.fog * 0.3)); g.addColorStop(0.25, rgba(L.near, 0.35)); g.addColorStop(1, rgba(L.near, 0.82));
          c.fillStyle = g; c.fillRect(0, hy, W, deep);
          // the far shore, and its reflection
          const sh = ridge(11), sh2 = ridge(29);
          for (const [f, k, amp, col] of [[sh2, 0.012, 0.09, far(0.75)], [sh, 0.02, 0.055, far(0.45)]]) {
            c.beginPath(); c.moveTo(0, hy);
            for (let x = 0; x <= W; x += 4) c.lineTo(x, hy - f(x * k) * H * amp - H * 0.008);
            c.lineTo(W, hy); c.closePath(); c.fillStyle = rgba(col); c.fill();
            c.beginPath(); c.moveTo(0, hy);
            for (let x = 0; x <= W; x += 4) c.lineTo(x, hy + (f(x * k) * H * amp + H * 0.008) * 0.8);
            c.lineTo(W, hy); c.closePath(); c.fillStyle = rgba(col, 0.55); c.fill();
          }
          c.fillStyle = rgba(L.rim, 0.05 + L.rimA * 0.25); c.fillRect(0, hy - 0.5, W, 1); // the waterline catches the light
          // reeds in the near corners
          const r = rand(7);
          for (let i = 0; i < 70; i++) {
            const left = i % 2 === 0, x = left ? r() * W * 0.22 : W - r() * W * 0.22, h = H * (0.08 + r() * 0.16), bend = (r() - 0.5) * 30;
            c.strokeStyle = rgba(L.near, 0.9); c.lineWidth = 0.8 + r() * 1.2;
            c.beginPath(); c.moveTo(x, H + 2); c.quadraticCurveTo(x + bend * 0.3, H - h * 0.6, x + bend, H - h); c.stroke();
          }
        },
      },

      // ribs and vertebrae where the vaults should be, receding toward a light; the sky shows between them
      cathedral: {
        horizon: [0.64, 0.6], safe: { land: [[0.05, 0.12], [0.6, 0.12]], port: [[0.06, 0.1], [0.06, 0.72]] },
        static(c) {
          const vx = W / 2, vy = hy - H * 0.04, ribs = 17;
          const glow = c.createRadialGradient(vx, vy, 0, vx, vy, Math.max(W, H) * 0.42);
          glow.addColorStop(0, rgba([255, 222, 170], 0.55 - 0.2 * (1 - L.n))); glow.addColorStop(0.25, rgba([235, 170, 110], 0.18)); glow.addColorStop(1, rgba([0, 0, 0], 0));
          c.fillStyle = glow; c.fillRect(0, 0, W, H);
          // the floor: a nave of stone in perspective
          const fg = c.createLinearGradient(0, vy, 0, H);
          fg.addColorStop(0, rgba(mix(far(0.9), [240, 190, 140], 0.25), 0)); fg.addColorStop(0.12, rgba(mix(far(0.8), [240, 190, 140], 0.2), 0.9)); fg.addColorStop(1, rgba(L.near));
          c.fillStyle = fg; c.fillRect(0, vy, W, H - vy);
          c.strokeStyle = rgba(L.rim, 0.06); c.lineWidth = 1;
          for (let i = -8; i <= 8; i++) { c.beginPath(); c.moveTo(vx, vy); c.lineTo(vx + i * W * 0.18, H); c.stroke(); }
          const apex = [];
          for (let i = ribs - 1; i >= 0; i--) {
            const s = 1 / (1 + i * 0.3), hw = W * (port ? 0.9 : 0.56) * s + 8, base = vy + (H * 1.02 - vy) * s, ah = H * (port ? 0.78 : 1) * s, th = (port ? 40 : 54) * s + 1.5;
            const col = mix(far(i / ribs), [210, 160, 120], (i / ribs) * 0.25), P = [];
            // a pointed arch, as two curves meeting at the apex
            const seg = (x0, y0, c1x, c1y, c2x, c2y, x1, y1) => { for (let k = 0; k <= 24; k++) { const u = k / 24, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, d = 3 * (1 - u) * u * u, e = u ** 3; P.push([a * x0 + b * c1x + d * c2x + e * x1, a * y0 + b * c1y + d * c2y + e * y1]); } };
            seg(vx - hw, base, vx - hw * 1.02, base - ah * 0.7, vx - hw * 0.4, base - ah * 0.97, vx, base - ah);
            seg(vx, base - ah, vx + hw * 0.4, base - ah * 0.97, vx + hw * 1.02, base - ah * 0.7, vx + hw, base);
            apex.push([vx, base - ah, th, col]);
            c.lineCap = "round"; c.lineJoin = "round";
            c.strokeStyle = rgba(col); c.lineWidth = th * 0.42;
            c.beginPath(); P.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
            // the vertebrae: a bone at every joint, turned along the rib
            for (let k = 1; k < P.length - 1; k++) {
              const [x, y] = P[k], [x2, y2] = P[k + 1], ang = Math.atan2(y2 - y, x2 - x), w = th * (0.42 + 0.1 * Math.sin(k * 1.7));
              c.save(); c.translate(x, y); c.rotate(ang);
              c.fillStyle = rgba(col); c.beginPath(); c.ellipse(0, 0, w * 0.62, w * 0.5, 0, 0, Math.PI * 2); c.fill();
              c.beginPath(); c.ellipse(0, -w * 0.55, w * 0.16, w * 0.32, 0, 0, Math.PI * 2); c.fill(); // the process of each bone, outward
              c.strokeStyle = rgba(mix(col, [255, 220, 170], 0.5), 0.18 + 0.2 * (1 - i / ribs)); c.lineWidth = 0.7;
              c.beginPath(); c.ellipse(0, 0, w * 0.62, w * 0.5, 0, Math.PI * 0.1, Math.PI * 0.9); c.stroke(); // lit from the light ahead
              c.restore();
            }
          }
          // the keel: a spine along the apexes
          c.strokeStyle = rgba(L.near); c.lineWidth = 2;
          c.beginPath(); apex.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
          for (const [x, y, th, col] of apex) { c.fillStyle = rgba(col); c.beginPath(); c.arc(x, y, th * 0.42, 0, Math.PI * 2); c.fill(); }
        },
        over(c, t) { // dust turning in the light
          const vx = W / 2, vy = hy - H * 0.04, r = rand(3);
          for (let i = 0; i < 36; i++) {
            const a = r() * Math.PI * 2, d = r() * Math.min(W, H) * 0.3, sp = 0.02 + r() * 0.05;
            const x = vx + Math.cos(a + t * sp) * d, y = vy + Math.sin(a + t * sp) * d * 0.6 - ((t * 4 * sp * 10 + r() * 200) % 200) * 0.2;
            c.fillStyle = rgba([255, 226, 180], 0.25 + 0.25 * Math.sin(t + i)); c.fillRect(x, y, 1.2, 1.2);
          }
        },
      },

      // crystal stems whose blossoms are molecules; at night their nitrogen glows
      garden: {
        horizon: [0.64, 0.66], safe: { land: [[0.06, 0.13], [0.6, 0.13]], port: [[0.06, 0.11], [0.06, 0.26]] },
        setup() {
          const r = rand(23), keys = Object.keys(MOLECULES);
          const n = port ? 9 : 17;
          this.stems = Array.from({ length: n }, (_, i) => {
            const z = r(), s = 0.5 + (1 - z) * 0.9;
            return { x: (i + 0.5 + (r() - 0.5) * 0.8) / n, z, s, h: 0.07 + r() * 0.09, ph: r() * 6.3, m: MOLECULES[keys[Math.floor(r() * keys.length)]], rot: r() * 6.3 };
          }).sort((a, b) => b.z - a.z);
        },
        static(c) {
          const h1 = ridge(41), h2 = ridge(43);
          for (const [f, k, amp, col, lift] of [[h2, 0.006, 0.07, far(0.7), 0.02], [h1, 0.01, 0.05, far(0.3), -0.04]]) {
            c.beginPath(); c.moveTo(0, H);
            for (let x = 0; x <= W; x += 4) c.lineTo(x, hy - lift * H - f(x * k) * H * amp);
            c.lineTo(W, H); c.closePath(); c.fillStyle = rgba(col); c.fill();
          }
          const g = c.createLinearGradient(0, hy, 0, H); g.addColorStop(0, rgba(L.near, 0)); g.addColorStop(1, rgba(L.near, 0.9));
          c.fillStyle = g; c.fillRect(0, hy, W, H - hy);
        },
        over(c, t) {
          const N = rgba(L.acc), glass = mix(L.hor, [235, 240, 255], 0.5 + 0.3 * L.n);
          for (const s of this.stems) {
            const x0 = s.x * W, y0 = hy + H * 0.01 + (1 - s.z) * (H - hy) * 0.28, len = s.h * H * s.s;
            const sway = reduceMotion ? 0 : Math.sin(t * 0.5 + s.ph) * 6 * s.s;
            const tx = x0 + sway, ty = y0 - len;
            const col = mix(far(s.z * 0.8), glass, 0.25);
            c.strokeStyle = rgba(col, 0.85); c.lineWidth = 1.4 * s.s;
            c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + sway * 0.2, y0 - len * 0.5, tx, ty); c.stroke();
            // two crystal leaves
            for (const [u, side] of [[0.35, -1], [0.55, 1]]) {
              const lx = x0 + sway * 0.2 * u, ly = y0 - len * u, w = 12 * s.s;
              c.fillStyle = rgba(col, 0.5); c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx + side * w, ly - w * 0.9); c.lineTo(lx + side * w * 0.3, ly - w * 0.2); c.closePath(); c.fill();
            }
            // the blossom: a molecule, turning very slowly
            const atoms = Object.entries(s.m.atoms), mx = atoms.reduce((a, [, p]) => a + p[0], 0) / atoms.length, my = atoms.reduce((a, [, p]) => a + p[1], 0) / atoms.length;
            const b = 10 * s.s, rot = s.rot + (reduceMotion ? 0 : t * 0.02), cr = Math.cos(rot), sr = Math.sin(rot), P = {};
            for (const [id, [ax, ay]] of atoms) { const dx = (ax - mx) * b, dy = -(ay - my) * b; P[id] = [tx + dx * cr - dy * sr, ty - b * 2.5 + dx * sr + dy * cr]; }
            c.strokeStyle = rgba(glass, 0.55 + 0.25 * L.n); c.lineWidth = 0.8 * s.s;
            c.beginPath(); for (const [a2, b2] of s.m.bonds) { c.moveTo(...P[a2]); c.lineTo(...P[b2]); } c.stroke();
            for (const [id, [px, py]] of Object.entries(P)) {
              const nitrogen = atomOf(id) === "N";
              if (nitrogen && L.n > 0.05) {
                const pulse = 0.6 + 0.4 * Math.sin(t * 0.8 + s.ph + px * 0.01), rr = 9 * s.s;
                const gl = c.createRadialGradient(px, py, 0, px, py, rr); gl.addColorStop(0, rgba(L.acc, 0.55 * L.n * pulse)); gl.addColorStop(1, rgba(L.acc, 0));
                c.fillStyle = gl; c.fillRect(px - rr, py - rr, rr * 2, rr * 2);
              }
              c.fillStyle = nitrogen ? N : rgba(glass, 0.8); c.beginPath(); c.arc(px, py, (nitrogen ? 1.6 : 1) * s.s, 0, Math.PI * 2); c.fill();
            }
          }
        },
      },

      // trees that fork and fork again; a path that forks below them
      forking: {
        horizon: [0.64, 0.66], safe: { land: [[0.06, 0.13], [0.6, 0.13]], port: [[0.06, 0.11], [0.06, 0.26]] },
        static(c) {
          const h1 = ridge(61);
          const groundY = (x) => hy + H * 0.02 - h1(x * 0.004) * H * 0.06;
          c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 4) c.lineTo(x, groundY(x)); c.lineTo(W, H); c.closePath();
          const g = c.createLinearGradient(0, hy - H * 0.05, 0, H); g.addColorStop(0, rgba(far(0.45))); g.addColorStop(1, rgba(L.near)); c.fillStyle = g; c.fill();
          // the path: one, then two, then four, toward the horizon
          const fork = (x, y, ang, len, w, depth) => {
            if (depth > 4 || len < 6) return;
            const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
            c.strokeStyle = rgba(mix(L.hor, L.rim, 0.3), 0.1 + 0.1 * (1 - depth / 5) + L.rimA * 0.1); c.lineWidth = w;
            c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo((x + x2) / 2 + Math.cos(ang + 1.57) * len * 0.12, (y + y2) / 2, x2, y2); c.stroke();
            fork(x2, y2, ang - 0.34, len * 0.55, w * 0.55, depth + 1); fork(x2, y2, ang + 0.34, len * 0.55, w * 0.55, depth + 1);
          };
          fork(W / 2, H + 4, -Math.PI / 2, (H - hy) * 0.55, Math.max(10, W * 0.018), 0);
          // trees: each branch splits in two, nine times; the far ones fade into the air
          const r = rand(5);
          const tree = (x, y, len, ang, w, depth, col) => {
            if (depth === 0) return;
            const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
            c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
            const spread = 0.32 + r() * 0.22;
            tree(x2, y2, len * (0.68 + r() * 0.1), ang - spread + (r() - 0.5) * 0.2, w * 0.7, depth - 1, col);
            tree(x2, y2, len * (0.68 + r() * 0.1), ang + spread + (r() - 0.5) * 0.2, w * 0.7, depth - 1, col);
          };
          c.lineCap = "round";
          const spots = [[0.08, 0.95, 1], [0.92, 0.95, 1], [0.24, 0.55, 0.6], [0.77, 0.6, 0.55], [0.38, 0.3, 0.36], [0.63, 0.28, 0.34], [0.5, 0.12, 0.25], [0.15, 0.25, 0.3], [0.86, 0.22, 0.3]];
          for (const [fx, depth, s] of spots.sort((a, b) => a[1] - b[1])) {
            const x = fx * W, y = groundY(x) + (1 - depth) * -H * 0.01 + depth * (H - hy) * 0.45;
            tree(x, y, H * 0.16 * s, -Math.PI / 2 + (r() - 0.5) * 0.1, 7 * s, 9, rgba(far((1 - depth) * 0.85)));
          }
        },
        over(c, t) { // fireflies, only after dark
          if (L.n < 0.15) return;
          const r = rand(9);
          for (let i = 0; i < 22; i++) {
            const bx = r() * W, by = hy + r() * (H - hy) * 0.8, sp = 0.1 + r() * 0.2;
            const x = bx + Math.sin(t * sp + i) * 30, y = by + Math.cos(t * sp * 1.3 + i * 2) * 14, on = Math.max(0, Math.sin(t * (0.4 + r() * 0.6) + i * 3));
            const rr = 6, gl = c.createRadialGradient(x, y, 0, x, y, rr);
            gl.addColorStop(0, rgba(L.acc, 0.7 * on * L.n)); gl.addColorStop(1, rgba(L.acc, 0));
            c.fillStyle = gl; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
          }
        },
      },

      // ridges of old firs in mist; after dark, spores that glow and rise
      forest: {
        horizon: [0.6, 0.52], safe: { land: [[0.06, 0.13], [0.6, 0.13]], port: [[0.06, 0.11], [0.06, 0.26]] },
        static(c) {
          const layers = 5;
          for (let l = 0; l < layers; l++) {
            const k = 1 - l / (layers - 1), f = ridge(70 + l), base = hy - H * 0.06 + l * (H - hy) * 0.13, amp = H * (0.07 - l * 0.008), r = rand(80 + l);
            const col = far(k * 0.95), sz = 0.6 + l * 0.7;
            c.fillStyle = rgba(col);
            c.beginPath(); c.moveTo(0, H);
            for (let x = 0; x <= W; x += 3) c.lineTo(x, base - f(x * 0.004 + l * 9) * amp);
            c.lineTo(W, H); c.closePath(); c.fill();
            // firs along the ridge
            for (let x = -10; x < W + 10; x += (6 + r() * 10) * sz) {
              const y = base - f(x * 0.004 + l * 9) * amp + 2, h = (22 + r() * 26) * sz, w = h * 0.26;
              c.beginPath(); c.moveTo(x, y - h);
              for (let tier = 1; tier <= 4; tier++) { const ty = y - h + (h * tier) / 4; c.lineTo(x + w * (tier / 4) * 1.1, ty); c.lineTo(x + w * (tier / 4) * 0.45, ty - h * 0.03); }
              c.lineTo(x + w * 0.45, y); c.lineTo(x - w * 0.45, y);
              for (let tier = 4; tier >= 1; tier--) { const ty = y - h + (h * tier) / 4; c.lineTo(x - w * (tier / 4) * 0.45, ty - h * 0.03); c.lineTo(x - w * (tier / 4) * 1.1, ty); }
              c.closePath(); c.fill();
            }
            // mist between the ridges
            const m = c.createLinearGradient(0, base - amp, 0, base + H * 0.06);
            m.addColorStop(0, rgba(L.hor, 0)); m.addColorStop(0.6, rgba(L.hor, 0.12 + L.fog * 0.3)); m.addColorStop(1, rgba(L.hor, 0));
            c.fillStyle = m; c.fillRect(0, base - amp, W, H * 0.06 + amp);
          }
        },
        over(c, t) {
          if (L.n < 0.1) return;
          const r = rand(13);
          for (let i = 0; i < 46; i++) {
            const x = r() * W + Math.sin(t * 0.2 + i) * 12, rise = (t * (4 + r() * 6) + r() * H) % (H - hy + 80);
            const y = H - rise, col = i % 3 ? L.pho : L.acc, a = 0.6 * L.n * Math.min(1, rise / 60) * (0.5 + 0.5 * Math.sin(t * 0.7 + i));
            const rr = 4 + r() * 3, gl = c.createRadialGradient(x, y, 0, x, y, rr);
            gl.addColorStop(0, rgba(col, a)); gl.addColorStop(1, rgba(col, 0));
            c.fillStyle = gl; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
          }
        },
      },
    };

    function resize() {
      dpr = Math.min(dprMax, devicePixelRatio || 1);
      W = canvas.clientWidth; H = canvas.clientHeight; port = H > W;
      hy = H * (WORLDS[current]?.horizon?.[port ? 1 : 0] ?? (port ? 0.6 : 0.64));
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      cache = document.createElement("canvas"); cache.width = canvas.width; cache.height = canvas.height;
      bake();
    }
    function bake() {
      if (!current || !L || !cache) return;
      const c = cache.getContext("2d");
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cache.width, cache.height); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      WORLDS[current].static(c);
    }
    function frame(t) {
      if (!current || !L || !cache) return;
      const c = canvas.getContext("2d"), w = WORLDS[current];
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      w.under?.(c, t);
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cache, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      w.over?.(c, t);
    }
    return {
      set(id) { if (!WORLDS[id]) return; current = id; WORLDS[id].setup?.(); resize(); },
      state(s) {
        st = s; L = light(s);
        // the horizon's colour is read from the sky itself, so the land's far edge melts into it
        try {
          const cv = s.canvases[0], k = cv.width / (W + 2 * s.bleed), g = cv.getContext("2d");
          const px = [0.2, 0.5, 0.8].map((f) => g.getImageData(Math.round((W * f + s.bleed) * k), Math.round((hy - 6 + s.bleed) * k), 1, 1).data);
          L.hor = mix([0, 1, 2].map((i) => px.reduce((a, q) => a + q[i], 0) / 3), L.hor, 0.25);
        } catch { /* keep the computed horizon */ }
        bake();
      },
      resize, frame,
      safe() { const s = WORLDS[current]?.safe; return (s && (port ? s.port : s.land)) || [[0.06, 0.12]]; },
      stop() { current = null; },
    };
  }
  return { ids, mount };
})();
