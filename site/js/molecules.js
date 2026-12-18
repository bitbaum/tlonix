// Skeletal formulas in bond lengths (y up); [a, b, 2] is a double bond.
// In the sky they are constellations of their own, named in Latin like the others, so they sit among Lyra and Cygnus
// as equals. They are drawn like faint stars; the only tell is a slight thermal tremor.
const INDOLE = {
  C3a: [0.866, 0.5], C4: [0, 1], C5: [-0.866, 0.5], C6: [-0.866, -0.5], C7: [0, -1], C7a: [0.866, -0.5],
  N1: [1.817, -0.809], C2: [2.405, 0], C3: [1.817, 0.809],
};
const INDOLE_BONDS = [
  ["C3a", "C4"], ["C4", "C5", 2], ["C5", "C6"], ["C6", "C7", 2], ["C7", "C7a"], ["C7a", "C3a", 2],
  ["C7a", "N1"], ["N1", "C2"], ["C2", "C3", 2], ["C3", "C3a"],
];
const ARM = { Ca: [2.126, 1.76], Cb: [3.104, 1.968], N: [3.413, 2.919], Me1: [4.391, 3.127], Me2: [2.744, 3.662] };
const ARM_BONDS = [["C3", "Ca"], ["Ca", "Cb"], ["Cb", "N"], ["N", "Me1"], ["N", "Me2"]];

const MOLECULES = {
  dmt: { name: "Liana", atoms: { ...INDOLE, ...ARM }, bonds: [...INDOLE_BONDS, ...ARM_BONDS] },
  meo: { name: "Bufo", atoms: { ...INDOLE, ...ARM, O: [-1.732, 1], Me3: [-1.732, 2] }, bonds: [...INDOLE_BONDS, ...ARM_BONDS, ["C5", "O"], ["O", "Me3"]] },
  psilocybin: { name: "Caro Deorum",
    atoms: { ...INDOLE, ...ARM, O: [0, 2], P: [-0.866, 2.5], O2: [-0.866, 3.5], O3: [-1.866, 2.5], O4: [-1.4, 1.65] },
    bonds: [...INDOLE_BONDS, ...ARM_BONDS, ["C4", "O"], ["O", "P"], ["P", "O2", 2], ["P", "O3"], ["P", "O4"]],
  },
  serotonin: { name: "Aestus",
    atoms: { ...INDOLE, Ca: ARM.Ca, Cb: ARM.Cb, N: ARM.N, O: [-1.732, 1] },
    bonds: [...INDOLE_BONDS, ["C3", "Ca"], ["Ca", "Cb"], ["Cb", "N"], ["C5", "O"]],
  },
  // Ergoline: benzene and ring C share C11–C16, the pyrrole bridges their peri
  // positions through C16, ring D shares C5–C10 with ring C.
  lsd: { name: "Birota",
    atoms: {
      C16: [0.866, 0.5], C15: [0, 1], C14: [-0.866, 0.5], C13: [-0.866, -0.5], C12: [0, -1], C11: [0.866, -0.5],
      N1: [0.37, 1.95], C2: [1.36, 1.95], C3: [1.732, 1], C4: [2.598, 0.5], C5: [2.598, -0.5], C10: [1.732, -1],
      N6: [3.464, -1], C7: [3.464, -2], C8: [2.598, -2.5], C9: [1.732, -2], Me: [4.33, -0.5],
      Cam: [2.598, -3.5], O: [1.732, -4], Nam: [3.464, -4], E1: [3.464, -5], E2: [4.33, -5.5], E3: [4.33, -3.5], E4: [5.196, -4],
    },
    bonds: [
      ["C16", "C15"], ["C15", "C14", 2], ["C14", "C13"], ["C13", "C12", 2], ["C12", "C11"], ["C11", "C16", 2],
      ["C15", "N1"], ["N1", "C2"], ["C2", "C3", 2], ["C3", "C16"], ["C3", "C4"], ["C4", "C5"], ["C5", "C10"], ["C10", "C11"],
      ["C5", "N6"], ["N6", "C7"], ["C7", "C8"], ["C8", "C9"], ["C9", "C10", 2], ["N6", "Me"],
      ["C8", "Cam"], ["Cam", "O", 2], ["Cam", "Nam"], ["Nam", "E1"], ["E1", "E2"], ["Nam", "E3"], ["E3", "E4"],
    ],
  },
  mdma: { name: "Adam",
    atoms: {
      p0: [0.866, 0.5], p1: [0, 1], p2: [-0.866, 0.5], p3: [-0.866, -0.5], p4: [0, -1], p5: [0.866, -0.5],
      O1: [-1.817, 0.809], CH2: [-2.405, 0], O2: [-1.817, -0.809], Ca: [1.732, 1], Cb: [2.598, 0.5], Me: [2.598, -0.5], N: [3.464, 1], NMe: [4.33, 0.5],
    },
    bonds: [
      ["p0", "p1"], ["p1", "p2", 2], ["p2", "p3"], ["p3", "p4", 2], ["p4", "p5"], ["p5", "p0", 2],
      ["p2", "O1"], ["O1", "CH2"], ["CH2", "O2"], ["O2", "p3"], ["p0", "Ca"], ["Ca", "Cb"], ["Cb", "Me"], ["Cb", "N"], ["N", "NMe"],
    ],
  },
  // 2C-B: a phenethylamine — the ring with its two methoxy arms at 2 and 5,
  // the bromine at 4 (the larger star), and the ethylamine chain.
  "2cb": { name: "Nexus",
    atoms: {
      p0: [0.866, 0.5], p1: [0, 1], p2: [-0.866, 0.5], p3: [-0.866, -0.5], p4: [0, -1], p5: [0.866, -0.5],
      O1: [0, 2], Me1: [-0.866, 2.5], O2: [0, -2], Me2: [0.866, -2.5], Br: [-1.732, -1],
      Ca: [1.732, 1], Cb: [2.598, 0.5], N: [3.464, 1],
    },
    bonds: [
      ["p0", "p1", 2], ["p1", "p2"], ["p2", "p3", 2], ["p3", "p4"], ["p4", "p5", 2], ["p5", "p0"],
      ["p1", "O1"], ["O1", "Me1"], ["p4", "O2"], ["O2", "Me2"], ["p3", "Br"], ["p0", "Ca"], ["Ca", "Cb"], ["Cb", "N"],
    ],
  },
  // Mescaline: the phenethylamine chain on a ring with three methoxy arms, at 3, 4 and 5.
  mescaline: {
    name: "Porta",
    atoms: {
      p0: [0.866, 0.5], p1: [0, 1], p2: [-0.866, 0.5], p3: [-0.866, -0.5], p4: [0, -1], p5: [0.866, -0.5],
      O3: [-1.732, 1], Me3: [-1.732, 2], O4: [-1.732, -1], Me4: [-2.598, -0.5], O5: [0, -2], Me5: [0.866, -2.5],
      Ca: [1.732, 1], Cb: [2.598, 0.5], N: [3.464, 1],
    },
    bonds: [
      ["p0", "p1", 2], ["p1", "p2"], ["p2", "p3", 2], ["p3", "p4"], ["p4", "p5", 2], ["p5", "p0"],
      ["p2", "O3"], ["O3", "Me3"], ["p3", "O4"], ["O4", "Me4"], ["p4", "O5"], ["O5", "Me5"], ["p0", "Ca"], ["Ca", "Cb"], ["Cb", "N"],
    ],
  },
  // A nonapeptide of some seventy heavy atoms, drawn by residue: a ring of six
  // closed by the disulfide bridge (the two larger stars), and a tail of three.
  oxytocin: { name: "Vinculum",
    atoms: {
      cys1: [0, 1.307], tyr2: [0.924, 0.924], ile3: [1.307, 0], gln4: [0.924, -0.924], asn5: [0, -1.307], cys6: [-0.924, -0.924],
      S6: [-1.307, 0], S1: [-0.924, 0.924], pro7: [-1.631, -1.631], leu8: [-2.597, -1.89], gly9: [-3.304, -2.597], Nt: [-4.27, -2.856],
    },
    bonds: [
      ["cys1", "tyr2"], ["tyr2", "ile3"], ["ile3", "gln4"], ["gln4", "asn5"], ["asn5", "cys6"], ["cys6", "S6"], ["S6", "S1"], ["S1", "cys1"],
      ["cys6", "pro7"], ["pro7", "leu8"], ["leu8", "gly9"], ["gly9", "Nt"],
    ],
  },
};
// Which molecule goes where, for this page on this day: the page's sky takes the first, the sections and the
// footer the next ones, so no two on a page are the same and the same page shows others tomorrow.
function mulberry(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function moleculeOrder(date = siteMoment().date) {
  const keys = Object.keys(MOLECULES);
  const day = Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
  let seed = [...location.pathname.replace(/\/$/, "/index.html")].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, Math.imul(day + 1, 2654435761) >>> 0) || 1;
  const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; seed = Math.imul(seed ^ (seed >>> 13), 3266489909) >>> 0; return seed / 4294967296; };
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  return keys;
}

const atomOf = (k) => (/^N/.test(k) && k !== "NMe" ? "N" : /^O/.test(k) ? "O" : /^S\d/.test(k) ? "S" : k === "P" ? "P" : k === "Cl" ? "Cl" : k === "Br" ? "Br" : "C");

/* ------------------------------------------------------------------ the molecules, scattered: one or two on every page, and one in the footer */
// Faint, each in its own place (a section's margin, behind a heading), never two on one screen.
// Which one sits where turns with the day and differs from page to page. Each trembles with its own heat.
onPage((signal) => {
  const keys = moleculeOrder().slice(1); // the first is the sky's
  const rnd = mulberry(keys.length * 977 + location.pathname.length);

  // slots: two sections far enough apart that they never share a screen, and the footer
  const secs = $$("main section").filter((s) => !s.parentElement.closest("section") && !s.matches(".hero, .band-top, .stage, .closing") && s.offsetHeight > 360);
  const slots = [];
  if (secs.length) slots.push(secs[Math.min(1, secs.length - 1)]);
  if (secs.length > 3) slots.push(secs[Math.min(secs.length - 1, Math.max(3, Math.floor(secs.length * 0.7)))]);
  const foot = $("footer");
  $(".mol-drift", foot)?.remove(); // the footer's molecule changes with the page
  if (foot) slots.push(foot);
  const made = slots.map((host, k) => {
    const key = keys[k % keys.length], m = MOLECULES[key], el = document.createElement("span");
    el.className = `mol-drift ${k % 2 ? "left" : "right"}`;
    el.dataset.mol = key;
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `<canvas></canvas><span class="mol-name">${esc(m.name)}</span>`;
    host.classList.add("has-mol");
    host.append(el);
    return drift(el, m, rnd() * Math.PI * 2);
  });
  signal.addEventListener("abort", () => made.forEach((x) => x.stop()));

  function drift(el, m, rot) {
    const cv = $("canvas", el), g = cv.getContext("2d"), atoms = Object.entries(m.atoms);
    const mx = atoms.reduce((a, [, p]) => a + p[0], 0) / atoms.length, my = atoms.reduce((a, [, p]) => a + p[1], 0) / atoms.length;
    const ext = Math.max(...atoms.map(([, p]) => Math.hypot(p[0] - mx, p[1] - my))), side = 168, bond = (side / 2 - 14) / ext;
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = cv.height = side * dpr; cv.style.width = cv.style.height = `${side}px`;
    const cr = Math.cos(rot), sr = Math.sin(rot), P0 = {}, vib = {};
    for (const [id, [x, y]] of atoms) {
      const dx = (x - mx) * bond, dy = -(y - my) * bond;
      P0[id] = [side / 2 + dx * cr - dy * sr, side / 2 + dx * sr + dy * cr];
      vib[id] = [Math.random() * 6.3, Math.random() * 6.3, 1.1 + Math.random() * 1.4];
    }
    let ink = "#ccc", acc = "#e8c07a";
    const colours = () => { const s = getComputedStyle(document.documentElement); ink = s.getPropertyValue("--ink-2").trim() || ink; acc = s.getPropertyValue("--accent").trim() || acc; };
    function paint(t) {
      const P = {};
      for (const id in P0) { const [a, b, w] = vib[id]; P[id] = [P0[id][0] + 0.45 * Math.sin(t * w + a), P0[id][1] + 0.45 * Math.sin(t * w * 1.17 + b)]; }
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.lineCap = "round"; g.lineWidth = 0.5; g.strokeStyle = ink; g.globalAlpha = 0.55;
      for (const [a, b, order] of m.bonds) {
        const [x1, y1] = P[a], [x2, y2] = P[b], dd = Math.hypot(x2 - x1, y2 - y1) || 1, k2 = 3.2 / dd, nx = (-(y2 - y1) / dd) * 1.5, ny = ((x2 - x1) / dd) * 1.5;
        for (const o of order === 2 ? [1, -1] : [0]) { g.beginPath(); g.moveTo(x1 + (x2 - x1) * k2 + nx * o, y1 + (y2 - y1) * k2 + ny * o); g.lineTo(x2 - (x2 - x1) * k2 + nx * o, y2 - (y2 - y1) * k2 + ny * o); g.stroke(); }
      }
      for (const [id, [px, py]] of Object.entries(P)) {
        const at = atomOf(id);
        g.globalAlpha = 1; g.fillStyle = ink;
        g.beginPath(); g.arc(px, py, at === "C" ? 0.75 : 0.95, 0, Math.PI * 2); g.fill();
      }
    }
    colours(); paint(0);
    let on = false, raf = 0, last = 0, stopped = false;
    const loop = (now) => { if (!on || stopped) return; raf = requestAnimationFrame(loop); if (now - last < 70) return; last = now; paint(now / 1000); };
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting && !reduceMotion; if (on) raf = requestAnimationFrame(loop); });
    io.observe(el);
    const mo = new MutationObserver(() => { colours(); paint(performance.now() / 1000); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-phase"] });
    // its name, for a pointer that rests on it or a finger that taps it
    let tm;
    const name = () => { el.classList.add("named"); clearTimeout(tm); tm = setTimeout(() => el.classList.remove("named"), 2600); };
    el.addEventListener("pointerenter", name); el.addEventListener("pointerdown", name);
    return { stop() { stopped = true; io.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); } };
  }
});
