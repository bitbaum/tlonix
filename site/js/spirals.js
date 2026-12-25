// Spirals, after Duchamp's rotoreliefs and Fischinger's Spiralen, drawn by the emblem's own construction: a stack of
// discs, each smaller than the last, whose centres walk a spiral inward, as one even-odd path. Rare on purpose: one
// section heading, and the page about the sign. Each turns once in minutes, only while it is on screen, and stands
// still under reduced motion.
//   [data-rotorelief]    a disc stack; data-discs, data-ratio, data-walk, data-turn change the construction
//   [data-interference]  two spirals of opposite hand turning against each other: the petals belong to neither
//   [data-fog-spiral]    a two-armed spiral in the haze, a few percent of the ground's light, painted once
const rotorelief = ({ discs = 12, ratio = 0.8, walk = 0.62, turn = 0.9, phase = -0.6 } = {}) => {
  let r = 47, x = 50, y = 50, a = phase, d = "";
  const f = (v) => +v.toFixed(3);
  for (let k = 0; k < discs; k++) {
    d += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    const next = r * ratio, step = (r - next) * walk; // each disc stays inside the last
    x += Math.cos(a) * step; y += Math.sin(a) * step; a += turn; r = next;
  }
  return d;
};

onPage(function spirals(signal) {
  const svg = (inner, cls) => `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${inner}</svg>`;
  const num = (el, k, v) => (el.dataset[k] != null ? Number(el.dataset[k]) : v);

  $$("[data-rotorelief]").forEach((el) => {
    if (el.firstElementChild) return;
    const o = { discs: num(el, "discs", 12), ratio: num(el, "ratio", 0.8), walk: num(el, "walk", 0.62), turn: num(el, "turn", 0.9) };
    el.innerHTML = svg(`<path fill="currentColor" fill-rule="evenodd" d="${rotorelief(o)}"/>`, "rr-disc");
  });

  // An Archimedean spiral, r = a * theta, as one polyline; its mirror has the other hand. The mirror's centre sits a
  // little off the middle, so as it turns the place where the two agree wanders, and the petals with it.
  const archimedes = (turns, hand, dx = 0) => {
    const pts = [], n = turns * 90;
    for (let i = 0; i <= n; i++) { const t = (i / n) * turns * Math.PI * 2, r = (47 * i) / n; pts.push(`${(50 + dx + r * Math.cos(hand * t)).toFixed(2)} ${(50 + r * Math.sin(hand * t)).toFixed(2)}`); }
    return `<path fill="none" stroke="currentColor" stroke-width="0.3" d="M${pts.join("L")}"/>`;
  };
  $$("[data-interference]").forEach((el) => {
    if (el.firstElementChild) return;
    const turns = num(el, "turns", 34);
    const clip = (id) => `<defs><clipPath id="${id}"><circle cx="50" cy="50" r="46.6"/></clipPath></defs>`;
    el.innerHTML = svg(clip("if-ca") + `<g clip-path="url(#if-ca)">${archimedes(turns, 1)}</g>`, "if-a") + svg(clip("if-cb") + `<g clip-path="url(#if-cb)">${archimedes(turns, -1, 2.4)}</g>`, "if-b");
  });

  $$("[data-fog-spiral]").forEach((el) => {
    if (el.firstElementChild) return;
    const N = 384, cv = document.createElement("canvas"), c = cv.getContext("2d"), img = c.createImageData(N, N);
    cv.width = cv.height = N;
    const fg = (getComputedStyle(document.documentElement).getPropertyValue("--fg-rgb") || "255,255,255").split(",").map(Number);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i - N / 2) / (N / 2), y = (j - N / 2) / (N / 2), r = Math.hypot(x, y) + 1e-3, th = Math.atan2(y, x);
      const arm = 0.5 + 0.5 * Math.cos(2 * th - 5.2 * Math.log(r)); // two arms, opening as they go out
      const v = arm ** 3 * Math.exp(-((r / 0.62) ** 2)) * (0.75 + 0.25 * rnd());
      const k = (j * N + i) * 4;
      img.data[k] = fg[0]; img.data[k + 1] = fg[1]; img.data[k + 2] = fg[2]; img.data[k + 3] = Math.round(v * 255);
    }
    c.putImageData(img, 0, 0);
    document.addEventListener("tlonix:redraw", () => c.putImageData(img, 0, 0), { signal }); // the canvas came back empty (theme.js)
    cv.className = "fog-disc";
    el.append(cv);
  });

  // only what is on screen turns
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)));
  $$("[data-rotorelief], [data-interference], [data-fog-spiral]").forEach((el) => io.observe(el));
  signal.addEventListener("abort", () => io.disconnect());

  // the spiral page: change the construction and watch it
  const lab = $("#rr-lab");
  if (lab) {
    const disc = $("[data-rotorelief] path", lab), out = (k) => $(`output[for="rr-${k}"]`, lab);
    const draw = () => {
      const o = { discs: +$("#rr-discs").value, ratio: +$("#rr-ratio").value / 100, walk: +$("#rr-walk").value / 100, turn: (+$("#rr-turn").value * Math.PI) / 180 };
      disc?.setAttribute("d", rotorelief(o));
      out("discs").textContent = o.discs; out("ratio").textContent = o.ratio.toFixed(2);
      out("walk").textContent = o.walk.toFixed(2); out("turn").textContent = `${$("#rr-turn").value}°`;
    };
    lab.addEventListener("input", draw, { signal });
    // back to the sign as it is drawn: each slider's own starting value
    $("[data-rr-reset]", lab)?.addEventListener("click", () => { lab.querySelectorAll("input[type=range]").forEach((i) => { i.value = i.defaultValue; }); draw(); }, { signal });
    draw();
  }
});
