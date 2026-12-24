// Figures drawn the way the sky draws its constellations: stars joined by fine lines, alive under the pointer.
//   <canvas class="fig" data-fig="orbis|machines" aria-hidden="true"></canvas>
// orbis: machines on a slowly turning globe; one builds, a neighbour builds again and checks, a small payment
//   goes back. The pointer turns the globe and picks the next machine to build.
// machines: one description and the machines it becomes (a laptop, a home server, a robot); each lights up in
//   turn as the description reaches it. The pointer lights the machine it is near.
// Under reduced motion each is drawn once, still. Nothing runs while a figure is off screen.
onPage(function figures(signal) {
  const canvases = $$("canvas.fig");
  if (!canvases.length) return;
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = (t) => t * t * (3 - 2 * t);
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const probe = document.createElement("canvas").getContext("2d");
  function rgbOf(value, fallback) {
    probe.fillStyle = fallback; probe.fillStyle = value || fallback;
    const v = probe.fillStyle;
    return v[0] === "#" ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.match(/[\d.]+/g).slice(0, 3).map(Number);
  }
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;

  function setup(cv) {
    const kind = cv.dataset.fig, host = cv.closest("section,figure,.band-top") || cv.parentElement;
    const c = cv.getContext("2d");
    let W = 0, H = 0, dpr = 1, boost = 1, ink = [200, 200, 210], gold = [232, 192, 122], shown = false, raf = 0, t0 = performance.now(), lastColour = 0;
    const ptr = { x: 0, y: 0, on: false };
    function colours() {
      const cs = getComputedStyle(cv);
      ink = rgbOf(cs.color, "#d8dae0");
      gold = rgbOf(cs.getPropertyValue("--accent").trim(), "#e8c07a");
      // faint lines that glow on the night read as nothing on a pale sky: by day they are drawn darker and a little heavier
      boost = document.documentElement.dataset.phase === "day" ? 2.2 : 1;
    }
    function size() {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(2, devicePixelRatio || 1);
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      colours();
    }
    function star(x, y, r, a, col = ink) {
      const g = c.createRadialGradient(x, y, 0, x, y, r * 5);
      g.addColorStop(0, rgba(col, a * 0.35)); g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 5, 0, TAU); c.fill();
      c.fillStyle = rgba(col, Math.min(1, a * boost)); c.beginPath(); c.arc(x, y, r * (boost > 1 ? 1.2 : 1), 0, TAU); c.fill();
    }
    function line(a, b, alpha, col = ink, w = 1) {
      c.strokeStyle = rgba(col, Math.min(1, alpha * boost)); c.lineWidth = w * (boost > 1 ? 1.3 : 1); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    const at = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

    /* ------------------------------------------------------------ orbis: a turning globe of machines */
    function orbis() {
      const r = rng(11), N = 15, nodes = [];
      for (let i = 0; i < N; i++) { // spread over the sphere, a little irregular, like stars
        const y = 1 - (2 * (i + 0.5)) / N + (r() - 0.5) * 0.08, rr = Math.sqrt(1 - y * y), th = i * 2.39996 + (r() - 0.5) * 0.5;
        nodes.push({ p: [Math.cos(th) * rr, y, Math.sin(th) * rr], m: 0.7 + r() * 0.8 });
      }
      const edges = new Set(); // each machine joined to its three nearest
      nodes.forEach((n, i) => {
        nodes.map((m, j) => [j, Math.hypot(n.p[0] - m.p[0], n.p[1] - m.p[1], n.p[2] - m.p[2])]).filter(([j]) => j !== i)
          .sort((a, b) => a[1] - b[1]).slice(0, 3).forEach(([j]) => edges.add(i < j ? `${i}-${j}` : `${j}-${i}`));
      });
      const E = [...edges].map((k) => k.split("-").map(Number));
      const near = (i) => E.filter((e) => e.includes(i)).map((e) => (e[0] === i ? e[1] : e[0]));
      let spin = 0.6, tilt = -0.35, from = 0, to = near(0)[0], cycle = 0, hover = -1;
      const PERIOD = 6;
      // beside the words the box is upright and the globe fills it; above them it keeps some sky around it
      const radius = () => Math.min(W, H) * (H > W ? 0.46 : 0.36);
      function project(t) {
        const R = radius(), cx = W / 2, cy = H / 2, ca = Math.cos(spin), sa = Math.sin(spin), cb = Math.cos(tilt), sb = Math.sin(tilt);
        return nodes.map((n) => {
          const [x0, y0, z0] = n.p, x = x0 * ca + z0 * sa, z1 = -x0 * sa + z0 * ca, y = y0 * cb - z1 * sb, z = y0 * sb + z1 * cb;
          return { x: cx + x * R, y: cy + y * R, z, m: n.m };
        });
      }
      return function draw(t, dt) {
        if (!reduceMotion) spin += dt * (0.05 + (ptr.on ? (ptr.x / W - 0.5) * 0.25 : 0));
        if (ptr.on && !reduceMotion) tilt += ((ptr.y / H - 0.5) * 0.9 - 0.35 - tilt) * Math.min(1, dt * 2);
        const P = project(t), R = radius();
        // the globe's outline: a faint ring, as an orbit is drawn in the sky
        c.strokeStyle = rgba(ink, 0.12); c.lineWidth = 1; c.beginPath(); c.ellipse(W / 2, H / 2, R * 1.08, R * 1.08, 0, 0, TAU); c.stroke();
        c.strokeStyle = rgba(ink, 0.08); c.beginPath(); c.ellipse(W / 2, H / 2, R * 1.08, R * 1.08 * Math.abs(Math.sin(tilt)) + 2, 0, 0, TAU); c.stroke();
        hover = -1;
        if (ptr.on) { let best = 44; P.forEach((p, i) => { const d = Math.hypot(p.x - ptr.x, p.y - ptr.y); if (d < best && p.z > -0.2) { best = d; hover = i; } }); }
        const front = (z) => 0.35 + 0.65 * (z + 1) / 2;
        for (const [i, j] of E) {
          const lit = i === hover || j === hover;
          line(P[i], P[j], (lit ? 0.6 : 0.22) * Math.min(front(P[i].z), front(P[j].z)), lit ? gold : ink, lit ? 1.3 : 1);
        }
        // one job: from builds, to builds again and compares, a small payment goes back
        const k = reduceMotion ? 0.62 : ((t / PERIOD) % 1), n = Math.floor(t / PERIOD);
        if (n !== cycle && !reduceMotion) { cycle = n; from = hover >= 0 ? hover : to; const nb = near(from); to = nb[Math.abs(n * 7) % nb.length]; }
        const A = P[from], B = P[to];
        if (k < 0.3) { const f = ease(k / 0.3); line(A, at(A, B, f), 0.8, gold, 1.6); star(at(A, B, f).x, at(A, B, f).y, 2.4, 1, gold); }
        else line(A, B, 0.75 * (k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25), gold, 1.6);
        if (k >= 0.3 && k < 0.55) { const f = (k - 0.3) / 0.25; c.strokeStyle = rgba(gold, 0.7 * (1 - f)); c.lineWidth = 1.2; c.beginPath(); c.arc(B.x, B.y, 4 + f * 22, 0, TAU); c.stroke(); }
        const match = k >= 0.55 && k < 0.8 ? 1 - Math.abs(k - 0.675) / 0.125 : 0;
        if (k >= 0.7 && k < 0.95) { const f = ease((k - 0.7) / 0.25); const q = at(B, A, f); star(q.x, q.y, 1.6, 0.95, gold); }
        P.map((p, i) => [p, i]).sort((a, b) => a[0].z - b[0].z).forEach(([p, i]) => {
          const on = i === from || i === to, a = front(p.z);
          star(p.x, p.y, (1.1 + p.m * 0.9) * (0.7 + 0.3 * a) * (i === hover ? 1.5 : 1), (on ? 0.95 : 0.75) * a, on && (match > 0 || i === from) ? gold : ink);
          if (on && match > 0) { c.strokeStyle = rgba(gold, match * 0.8); c.lineWidth = 1; c.beginPath(); c.arc(p.x, p.y, 7, 0, TAU); c.stroke(); }
        });
      };
    }

    /* ------------------------------------------------------------ machines: one description, many machines */
    function machines() {
      // each figure in a unit box (-1..1); pairs of point indices are its lines
      const FIG = {
        page: { pts: [[-0.6, -0.8], [0.3, -0.8], [0.6, -0.5], [0.6, 0.8], [-0.6, 0.8], [0.3, -0.5], [-0.35, -0.3], [0.35, -0.3], [-0.35, 0.1], [0.2, 0.1], [-0.35, 0.5], [0.3, 0.5]], ln: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [1, 5], [5, 2], [6, 7], [8, 9], [10, 11]] }, // a page with a folded corner
        laptop: { pts: [[-0.6, -0.65], [0.6, -0.65], [0.6, 0.2], [-0.6, 0.2], [-0.85, 0.5], [0.85, 0.5]], ln: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [2, 5], [4, 5]] },
        server: { pts: [[-0.45, -0.8], [0.45, -0.8], [0.45, 0.8], [-0.45, 0.8], [-0.45, -0.27], [0.45, -0.27], [-0.45, 0.27], [0.45, 0.27], [0.25, -0.55]], ln: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [6, 7]] },
        robot: { pts: [[-0.22, -0.9], [0.22, -0.9], [0.22, -0.5], [-0.22, -0.5], [-0.4, -0.35], [0.4, -0.35], [0.4, 0.3], [-0.4, 0.3], [-0.75, 0.05], [0.75, 0.05], [-0.25, 0.85], [0.25, 0.85]], ln: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [4, 8], [5, 9], [7, 10], [6, 11]] },
      };
      const ORDER = ["laptop", "server", "robot"], PERIOD = 4.5;
      function layout() {
        const wide = W > H * 1.15, s = wide ? Math.min(H * 0.17, W * 0.1) : Math.min(W * 0.16, H * 0.13);
        if (wide) return { page: { x: W * 0.3, y: H / 2, s: s * 1.3 }, laptop: { x: W * 0.72, y: H * 0.2, s }, server: { x: W * 0.72, y: H * 0.5, s }, robot: { x: W * 0.72, y: H * 0.8, s } };
        return { page: { x: W / 2, y: H * 0.28, s: s * 1.3 }, laptop: { x: W * 0.2, y: H * 0.74, s }, server: { x: W * 0.5, y: H * 0.74, s }, robot: { x: W * 0.8, y: H * 0.74, s } };
      }
      const place = (box, p) => ({ x: box.x + p[0] * box.s, y: box.y + p[1] * box.s });
      return function draw(t) {
        const L = layout(), k = reduceMotion ? 0.9 : (t / PERIOD) % 1, cur = reduceMotion ? -1 : Math.floor(t / PERIOD) % 3;
        let hover = null;
        if (ptr.on) { let best = Infinity; for (const name of ORDER) { const d = Math.hypot(L[name].x - ptr.x, L[name].y - ptr.y); if (d < L[name].s * 1.8 && d < best) { best = d; hover = name; } } }
        const src = L.page;
        ORDER.forEach((name, i) => { // the threads from the description to each machine
          const dst = L[name], active = name === hover || (i === cur && !hover);
          const a = { x: src.x, y: src.y }, b = { x: dst.x, y: dst.y };
          c.setLineDash([2, 5]); line(a, b, active ? 0.4 : 0.14, active ? gold : ink); c.setLineDash([]);
          if (active && !reduceMotion) { const f = ease(clamp(k / 0.45, 0, 1)); if (f < 1) star(at(a, b, f).x, at(a, b, f).y, 2.2, 1, gold); }
        });
        for (const name of ["page", ...ORDER]) {
          const box = L[name], fig = FIG[name], i = ORDER.indexOf(name);
          const active = name === "page" || name === hover || (i === cur && !hover);
          const built = name === "page" ? 1 : name === hover ? 1 : i === cur ? clamp((k - 0.4) / 0.4, 0, 1) : reduceMotion ? 1 : 0;
          const pts = fig.pts.map((p) => place(box, p));
          fig.ln.forEach(([u, v], n) => {
            const lit = n / fig.ln.length < built;
            line(pts[u], pts[v], lit ? (active ? 0.55 : 0.3) : 0.16, lit && active && name !== "page" ? gold : ink, lit ? 1.2 : 1);
          });
          pts.forEach((p, n) => star(p.x, p.y, name === "page" ? 1.5 : 1.3, (n / pts.length < built ? 0.95 : 0.4) * (active ? 1 : 0.8), n / pts.length < built && active && name !== "page" ? gold : ink));
        }
      };
    }

    const piece = kind === "orbis" ? orbis() : kind === "machines" ? machines() : null;
    if (!piece) return;
    let last = performance.now();
    function frame(now) {
      raf = 0;
      if (now - lastColour > 2000) { colours(); lastColour = now; }
      const t = Math.max(0, now - t0) / 1000, dt = clamp((now - last) / 1000, 0, 0.1); // a frame's time can precede setup
      last = now;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      piece(t, dt);
      if (shown && !reduceMotion) raf = requestAnimationFrame(frame);
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
    size();
    const ro = new ResizeObserver(() => { size(); kick(); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { shown = e.isIntersecting; if (shown) { last = performance.now(); kick(); } });
    io.observe(cv);
    const move = (e) => { const r = cv.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.on = ptr.x >= 0 && ptr.y >= 0 && ptr.x <= r.width && ptr.y <= r.height; if (reduceMotion) kick(); };
    document.addEventListener("tlonix:redraw", kick, { signal }); // the canvas came back empty (theme.js)
    host.addEventListener("pointermove", move, { signal, passive: true });
    host.addEventListener("pointerleave", () => { ptr.on = false; if (reduceMotion) kick(); }, { signal, passive: true });
    signal.addEventListener("abort", () => { ro.disconnect(); io.disconnect(); if (raf) cancelAnimationFrame(raf); });
    kick();
  }
  canvases.forEach(setup);
});
