// The molecules: real structures (molecules-data.js, generated with RDKit), each a constellation of its own among the
// real ones. A molecule is drawn flat, as a chemist draws it, and it keeps that shape: it is never turned in depth,
// bent or shaken. It is pinned to a place among the stars, so it moves as they do and no faster: once round in a day.
// One at a time, and only in a gap between the figures, the planets, the Moon and the words; where there is no gap
// there is none. It comes out slowly, stays, fades, and after a while another stands somewhere else.
// Its name (scripts/art/molecules.py has the list) shows when it is pointed at, as a constellation's does (sky.js).

const atomOf = (k) => k.match(/^[A-Z][a-z]?/)?.[0] || "C"; // an atom's id starts with its element

function mulberry(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = (s, h = 2166136261) => [...s].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, h);

// the flat formula, centred: xy in bonds (y up), its reach from the middle, its elements and bonds
const molShapes = new Map();
function molShape(key) {
  if (molShapes.has(key)) return molShapes.get(key);
  const m = MOLECULES[key], ids = Object.keys(m.atoms), xy = ids.map((id) => m.atoms[id]);
  const index = Object.fromEntries(ids.map((id, i) => [id, i]));
  const shape = { key, name: m.name, xy, ext: Math.max(...xy.map((p) => Math.hypot(...p))), el: ids.map(atomOf), bonds: m.bonds.map(([a, b, o]) => [index[a], index[b], o || 1]) };
  molShapes.set(key, shape);
  return shape;
}
// where its atoms stand in the frame: moved, turned and sized, all of them alike
function molPoints(shape, { x, y, angle, unit }) {
  const c = Math.cos(angle) * unit, s = Math.sin(angle) * unit;
  return shape.xy.map(([a, b]) => [x + a * c - b * s, y - a * s - b * c]);
}

// Bonds are the figures' lines, atoms their stars, a little brighter where it is not carbon.
function paintMolecule(g, shape, at, { line, star, lineA, starA }) {
  const P = molPoints(shape, at), gap = Math.min(4.5, at.unit * 0.18), off = Math.min(2, at.unit * 0.075);
  g.lineCap = "round"; g.lineWidth = SKY.lines.width;
  g.strokeStyle = `rgba(${line.join(",")},${lineA})`;
  for (const [i, j, order] of shape.bonds) {
    const [x1, y1] = P[i], [x2, y2] = P[j], d = Math.hypot(x2 - x1, y2 - y1), kx = ((x2 - x1) / d) * gap, ky = ((y2 - y1) / d) * gap;
    const nx = (-(y2 - y1) / d) * off, ny = ((x2 - x1) / d) * off;
    for (const s of order === 2 ? [1, -1] : [0]) { g.beginPath(); g.moveTo(x1 + kx + nx * s, y1 + ky + ny * s); g.lineTo(x2 - kx + nx * s, y2 - ky + ny * s); g.stroke(); }
  }
  P.forEach(([x, y], i) => {
    const mag = SKY.mol.mag(shape.el[i]);
    g.fillStyle = `rgba(${star.join(",")},${SKY.stars.alpha(mag) * starA})`;
    g.beginPath(); g.arc(x, y, SKY.stars.radius(mag), 0, 6.2832); g.fill();
  });
}

// Which one next: the hour and the page propose, chance disposes, and everyone has a turn before anyone has a second.
const molRecent = [], molOnScreen = new Set();
const molAsked = new URLSearchParams(location.search).get("mol"); // ?mol=lsd: that one, first, to look at it
function molSeed(salt = 0) {
  const hour = Math.floor(Date.now() / 3.6e6), path = location.pathname.replace(/\/$/, "/index.html");
  return mulberry((hashStr(path, Math.imul(hour + 1, 2654435761) >>> 0) ^ Math.imul(salt + 1, 40503)) >>> 0);
}
function molPick(rnd, fits) {
  const keys = Object.keys(MOLECULES).filter((k) => !molOnScreen.has(k) && fits(molShape(k)));
  if (!keys.length) return null;
  const waiting = keys.filter((k) => !molRecent.includes(k)), pool = waiting.length ? waiting : keys;
  if (!waiting.length) molRecent.length = 0;
  const key = molAsked && pool.includes(molAsked) ? molAsked : pool[Math.floor((Math.random() < 0.33 ? Math.random() : rnd()) * pool.length)];
  molRecent.push(key);
  return key;
}

// sky: what the page's sky lends it.
//   frame()        { x0, x1, y0, y1, unit }: where it may stand, and the length of a bond
//   free(points, least)  how far (px) the nearest figure, planet, Moon or word is from any of these points; -1 when
//                  nearer than `least` (SKY.mol.clear when left out)
//   pin(x, y)      that place among the stars, to be found again; null under the horizon
//   find(pin)      { x, y, angle } where the place is now, angle: how far the sky has turned since; null when it is gone
function moleculeGuest({ salt = 0, frame, free, pin, find }) {
  const rnd = molSeed(salt), M = SKY.mol, between = ([a, b]) => a + Math.random() * (b - a), now = () => performance.now() / 1000;
  let guest = null, next = 0, missed = 0;
  let first = true;
  const unitFor = (shape, f) => Math.min(f.unit, (Math.min(f.x1 - f.x0, f.y1 - f.y0) * 0.46) / shape.ext);

  // the widest gap out of many places and tilts, or none
  function settle(shape, f, unit) {
    const r = shape.ext * unit;
    let best = null;
    for (let i = 0; i < M.tries; i++) {
      const at = { x: f.x0 + r + rnd() * Math.max(0, f.x1 - f.x0 - 2 * r), y: f.y0 + r + rnd() * Math.max(0, f.y1 - f.y0 - 2 * r), angle: (rnd() - 0.5) * 2 * M.tilt, unit };
      const P = molPoints(shape, at), room = free([...P, ...shape.bonds.map(([a, b]) => [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2])]);
      if (room >= M.clear && (!best || room > best.room)) best = { ...at, room };
    }
    const place = best && pin(best.x, best.y);
    return place && { place, tilt: best.angle, unit, r };
  }
  function start(t, age) {
    const f = frame(), key = molPick(rnd, (shape) => unitFor(shape, f) >= M.unitLeast);
    let spot = null;
    if (key) for (const k of M.sizes) { const unit = unitFor(molShape(key), f) * k; if (unit >= M.unitLeast) spot = settle(molShape(key), f, unit); if (spot) break; }
    if (!spot) { // no gap for this one now: another soon, and it keeps its turn for when everyone else has had theirs
      next = t + (++missed % 6 ? 0.2 : between(M.gapSeconds) / 4);
      return;
    }
    missed = 0;
    guest = { key, name: MOLECULES[key].name, shape: molShape(key), ...spot, t0: t - age, stay: between(M.staySeconds), a: 0 };
    molOnScreen.add(key);
    moved();
  }
  function leave() { if (guest) molOnScreen.delete(guest.key); guest = null; next = now() + between(M.gapSeconds); }
  // the sky has turned, or the window has: it goes along, and leaves when its place is taken or gone
  function moved() {
    if (!guest) return;
    const at = find(guest.place), f = frame();
    if (!at || at.x < f.x0 || at.x > f.x1 || at.y < f.y0 || at.y > f.y1) { leave(); next = 0; first = true; return; }
    guest.x = at.x; guest.y = at.y; guest.angle = guest.tilt + at.angle;
    if (free(molPoints(guest.shape, guest), M.clear / 3) < 0) { leave(); next = 0; first = true; } // the Moon, or words that came later
  }
  return {
    get live() { return guest ? [guest] : []; },
    moved,
    // its brightness now, 0 to 1: it comes out like a star in the dusk
    step() {
      const t = now();
      if (!guest && t >= next) start(t, first ? M.fadeSeconds : 0); // the first is there when the page opens
      if (guest) first = false;
      if (!guest) return;
      const age = t - guest.t0, k = Math.max(0, Math.min(1, age / M.fadeSeconds, (guest.stay - age) / M.fadeSeconds));
      if (age >= guest.stay && !reduceMotion) return leave();
      guest.a = reduceMotion ? 1 : k * k * (3 - 2 * k);
    },
    // lineA, starA: the figures' line and star brightness now; hotLine: a figure's line when it is pointed at
    paint(g, { lineA, starA, hotLine, line, star, hot }) {
      if (!guest) return;
      const h = guest.name === hot;
      paintMolecule(g, guest.shape, guest, { line, star, lineA: (h ? Math.max(lineA, hotLine) : lineA * M.lineGain) * guest.a, starA: (h ? Math.max(starA, 0.9) : starA) * guest.a });
    },
    stop() { if (guest) molOnScreen.delete(guest.key); guest = null; },
  };
}
