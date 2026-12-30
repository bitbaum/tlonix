.pragma library
// Generated from worlds/lib/visitors.js by tools/build.mjs. Do not edit by hand.
// import "passersby.js" as Passersby;  Passersby.drawVisit(context, visit, seconds, { sunElev, calm })
// Who passes by. Now and then, never on a schedule, something alive crosses a World: a fox, a cat, a few
// birds, a plane. The desktop and the website draw it with these same lines, on a small canvas of its own
// that moves over the picture, so the World behind it need not be drawn again.
//
// A World says in its manifest who may come: "visitors": [{ "kind": "fox", "z": 8.2, "eye": 1.55 }, { "kind": "birds" }].
// z is how far away it walks and eye how high the World's eye stands, both in metres, so it is as large as it
// should be and has its feet on the ground. "back" ("left" or "right") is for a World with something in front of
// the path: it comes in from that side, stops, looks, and goes back the way it came. "lamp" (0..1) is the light it walks in after dark.
//
// view: { w, h, fov, horizon } the frame in pixels and the World's composition. rnd: a function like Math.random.

const KINDS = ["plane", "birds", "cat", "fox"];
const ANYWHERE = [{ kind: "plane" }, { kind: "birds" }];
const BEASTS = {
  fox: { tall: 0.4, pace: 1.05, coat: [176, 84, 30], pale: [222, 208, 190], dark: [38, 25, 20], ear: 1.15, sink: 0, brush: true },
  cat: { tall: 0.27, pace: 0.62, coat: [150, 116, 82], pale: [214, 200, 182], dark: [92, 68, 48], ear: 0.95, sink: 0.15, brush: false },
};
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rgb = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

// Who comes next, or null: nobody walks in the rain, and birds sleep at night.
function whoComes(list, light, rnd) {
  if (!light.calm) return null;
  const able = (list && list.length ? list : ANYWHERE).filter((v) => v.kind !== "birds" || light.sunElev > -5);
  return able.length ? able[Math.floor(rnd() * able.length) % able.length] : null;
}

// One visit from beginning to end: how long it lasts and how large a canvas it needs.
function visit(who, view, rnd) {
  const v = { kind: who.kind, dir: rnd() < 0.5 ? 1 : -1, seed: rnd(), lamp: who.lamp || 0, seconds: 0, w: 0, h: 0, feet: 0 };
  if (BEASTS[who.kind]) {
    const b = BEASTS[who.kind], perMetre = view.h / (2 * view.fov) / who.z, half = view.w / 2 / perMetre + b.tall * 2.6;
    v.unit = b.tall * perMetre; v.half = half; v.perMetre = perMetre;
    v.feet = view.h * (1 - view.horizon) + who.eye * perMetre;
    v.stop = mix(-0.35, 0.35, rnd()) * view.w / perMetre; v.rest = 4 + 3 * rnd();
    if (who.back) { v.back = true; v.dir = who.back === "right" ? -1 : 1; v.stop = mix(-0.32, 0.02, rnd()) * v.dir * view.w / perMetre; }
    v.pace = b.pace; v.walk = (who.back ? 2 * (v.stop * v.dir + half) : 2 * half) / b.pace; v.seconds = v.walk + v.rest;
    v.w = Math.ceil(v.unit * 5); v.h = Math.ceil(v.unit * 2.5);
  } else if (who.kind === "birds") {
    v.n = 3 + Math.floor(rnd() * 6); v.size = Math.min(view.w, view.h) * 0.013; v.y = mix(0.12, 0.34, rnd()) * view.h;
    v.w = Math.ceil(v.size * (v.n * 2.6 + 6)); v.h = Math.ceil(v.size * 16); v.seconds = mix(38, 60, rnd()) * Math.max(0.55, view.w / view.h / 1.78);
  } else {
    v.y = mix(0.07, 0.24, rnd()) * view.h; v.w = Math.ceil(view.w * 0.18); v.h = 40; v.seconds = mix(150, 230, rnd());
  }
  return v;
}

// Where it is after t seconds: along (metres from the middle), whether it stands still, how far it has turned to look.
function gait(v, t) {
  const at = v.stop * v.dir + v.half, reach = at / v.pace, ease = 0.5;
  const rested = Math.max(0, Math.min(v.rest, t - reach)), along = (t - rested) * v.pace, home = v.back && along > at; // on its way home
  const look = step(0, ease, rested) * (1 - step(v.rest - ease, v.rest, rested));
  return { x: v.dir * ((home ? 2 * at - along : along) - v.half), way: home ? -v.dir : v.dir, along, look, still: rested > 0 && rested < v.rest };
}
// The corner of its canvas in the frame after t seconds.
function placeOf(v, t, view) {
  if (BEASTS[v.kind]) { const g = gait(v, t); return { x: view.w / 2 + g.x * v.perMetre - v.w / 2, y: v.feet - v.h * 0.94 }; }
  const p = t / v.seconds, x = v.dir > 0 ? mix(-v.w, view.w, p) : mix(view.w, -v.w, p);
  return { x, y: v.y + (v.kind === "birds" ? Math.sin(p * 7 + v.seed * 6) * 0.03 : 0.03 * p) * view.h - v.h / 2 };
}

// ---- drawing -----------------------------------------------------------------------------------------------
function disc(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill(); }
function limb(c, hx, hy, fx, fy, bend, w0, w1, below) { // two bones from the hip to the foot; bend says which way the joint goes
  const dx = fx - hx, dy = fy - hy, d = Math.min(0.7, Math.hypot(dx, dy)), k = Math.sqrt(Math.max(0, 0.35 * 0.35 - d * d / 4)) * bend;
  const jx = hx + dx / 2 + dy / d * k, jy = hy + dy / 2 - dx / d * k;
  c.lineCap = "round"; c.lineJoin = "round";
  c.lineWidth = w0; c.beginPath(); c.moveTo(hx, hy); c.lineTo(jx, jy); c.stroke();
  c.strokeStyle = below; c.lineWidth = w1; c.beginPath(); c.moveTo(jx, jy); c.lineTo(fx, fy); c.lineTo(fx + 0.07, fy); c.stroke();
}
function foot(phase, stride) { // on the ground it goes back as fast as the body goes on; then it is lifted and set down again
  const f = phase - Math.floor(phase), on = 0.64;
  if (f < on) return [mix(stride / 2, -stride / 2, f / on), 0];
  const s = (f - on) / (1 - on); return [mix(-stride / 2, stride / 2, s * s * (3 - 2 * s)), -0.15 * Math.sin(s * Math.PI)];
}
function beast(c, v, t, light) {
  const b = BEASTS[v.kind], g = gait(v, t), day = Math.max(step(-9, 8, light.sunElev), v.lamp * 0.55), warm = v.lamp * (1 - step(-9, 4, light.sunElev));
  const lit = (col, k) => rgb([mix(9, col[0] * k * 0.8, day) * (1 + 0.15 * warm), mix(11, col[1] * k * 0.8, day), mix(16, col[2] * k * 0.8, day) * (1 - 0.35 * warm)], 1);
  const stride = 0.72, beat = g.along / b.tall / (stride / 0.64), walk = 1 - g.look, bob = 0.02 * Math.sin(beat * Math.PI * 4) * walk;
  c.save(); c.translate(v.w / 2, v.h * 0.94);
  c.fillStyle = `rgba(0,0,0,${0.12 + 0.16 * day})`; c.save(); c.scale(1, 0.11); disc(c, 0, 0, v.unit * 1.15); c.restore();
  c.scale(v.unit * g.way, v.unit);
  const leg = (hx, hy, phase, back, shade, thick) => {
    const [x, y] = foot(beat + phase, stride); c.strokeStyle = lit(b.coat, shade * 0.95);
    limb(c, hx, hy, hx + (back ? -0.06 : 0.02) + x * walk, y * walk - 0.02, back ? -1 : 1, thick, 0.085, lit(b.brush ? b.dark : b.coat, shade));
  };
  leg(-0.72, -0.66 + bob, 0.5, true, 0.5, 0.2); leg(0.44, -0.62 + bob, 0.75, false, 0.5, 0.13);
  // the tail
  const sway = 0.06 * Math.sin(t * 1.9) + 0.05 * Math.sin(beat * Math.PI * 2) * walk;
  if (b.brush) {
    const tip = [-2.0, -0.42 + sway], tail = () => { c.beginPath(); c.moveTo(-0.9, -0.98 + bob); c.bezierCurveTo(-1.25, -1.02, -1.62, -0.86 + sway, tip[0], tip[1]); c.bezierCurveTo(-1.68, -0.38 + sway, -1.25, -0.5, -0.92, -0.76 + bob); c.closePath(); };
    c.fillStyle = lit(b.coat, 0.86); tail(); c.fill();
    c.save(); tail(); c.clip(); c.fillStyle = lit(b.pale, 0.95); c.beginPath(); c.moveTo(-1.72, -1.2); c.lineTo(-1.62, 0); c.lineTo(-2.2, 0); c.lineTo(-2.2, -1.2); c.fill(); c.restore();
  } else {
    c.strokeStyle = lit(b.coat, 0.9); c.lineCap = "round"; c.lineWidth = 0.13; c.beginPath(); c.moveTo(-0.92, -0.9 + bob); c.bezierCurveTo(-1.3, -0.95, -1.18, -1.5, -1.36 + sway, -1.72); c.bezierCurveTo(-1.44 + sway, -1.86, -1.6 + sway, -1.84, -1.62 + sway * 2, -1.72); c.stroke();
  }
  // the body, darker along the belly
  const fur = c.createLinearGradient(0, -1.15, 0, -0.45); fur.addColorStop(0, lit(b.coat, 1.12)); fur.addColorStop(0.6, lit(b.coat, 0.85)); fur.addColorStop(1, lit(b.brush ? b.pale : b.coat, 0.62));
  c.fillStyle = fur; c.beginPath(); c.moveTo(-1.0, -0.76 + bob); c.bezierCurveTo(-1.06, -1.0, -0.78, -1.07, -0.45, -1.0 + bob); c.bezierCurveTo(-0.1, -0.94 + bob, 0.12, -0.97 + bob, 0.36, -1.04 + bob);
  c.bezierCurveTo(0.5, -1.08, 0.62, -1.24 + b.sink, 0.76, -1.36 + bob + b.sink); c.lineTo(0.95, -1.1 + bob + b.sink); c.bezierCurveTo(0.82, -0.94, 0.74, -0.76, 0.62, -0.62 + bob);
  c.bezierCurveTo(0.45, -0.48, 0.25, -0.53, 0.05, -0.56 + bob); c.bezierCurveTo(-0.2, -0.6, -0.42, -0.64, -0.58, -0.58); c.bezierCurveTo(-0.8, -0.44, -0.98, -0.56, -1.0, -0.76 + bob); c.fill();
  if (!b.brush) { c.strokeStyle = lit(b.dark, 0.9); c.lineWidth = 0.05; for (let i = 0; i < 7; i++) { const x = -0.82 + i * 0.17; c.beginPath(); c.moveTo(x, -0.985 + bob + 0.03 * Math.sin(i)); c.quadraticCurveTo(x + 0.07, -0.88, x + 0.02, -0.74 - 0.03 * (i % 2)); c.stroke(); } }
  leg(-0.8, -0.7 + bob, 0, true, 0.92, 0.24); leg(0.5, -0.64 + bob, 0.25, false, 0.92, 0.15);
  if (b.brush) { c.fillStyle = lit(b.pale, 0.85); c.beginPath(); c.moveTo(0.9, -1.12 + bob); c.bezierCurveTo(0.98, -0.9, 0.78, -0.72, 0.64, -0.68 + bob); c.bezierCurveTo(0.68, -0.86, 0.7, -1.0, 0.78, -1.14 + bob); c.fill(); }
  // the head: from the side while it walks, from the front while it looks at you
  c.save(); c.translate(0.9 - b.sink * 0.2, -1.27 + bob + 0.05 * g.look + b.sink); const s = b.brush ? 0.21 : 0.245, turn = g.look > 0.5;
  const ear = (x, lean, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x - 0.09, -s * 0.62); c.lineTo(x + lean, -s * 0.8 - 0.21 * b.ear); c.lineTo(x + 0.1, -s * 0.6); c.fill(); };
  if (!turn) {
    ear(-0.05, -0.03, lit(b.brush ? b.dark : b.coat, 0.7)); ear(0.05, -0.01, lit(b.coat, 0.95));
    c.fillStyle = lit(b.coat, 1.05); disc(c, 0, 0, s);
    if (b.brush) {
      const nose = s + 0.26;
      c.beginPath(); c.moveTo(0.04, -s * 0.94); c.quadraticCurveTo(s * 0.95, -0.09, nose, 0.03); c.lineTo(nose - 0.01, 0.085); c.lineTo(0.02, s * 0.95); c.fill();
      c.fillStyle = lit(b.pale, 0.95); c.beginPath(); c.moveTo(nose - 0.02, 0.075); c.quadraticCurveTo(0.12, 0.06, 0.0, 0.13); c.quadraticCurveTo(0.02, 0.21, 0.08, 0.18); c.fill();
      c.fillStyle = lit([20, 14, 12], 1); disc(c, nose - 0.01, 0.045, 0.028); disc(c, 0.1, -0.045, 0.022);
    } else {
      disc(c, 0.17, 0.06, 0.125);
      c.fillStyle = lit(b.pale, 0.95); disc(c, 0.19, 0.105, 0.085);
      c.fillStyle = lit([110, 62, 54], 1); disc(c, 0.285, 0.035, 0.022);
      c.fillStyle = lit([24, 20, 12], 1); disc(c, 0.145, -0.055, 0.026);
    }
  } else {
    ear(-0.12, -0.05, lit(b.coat, 0.9)); ear(0.12, 0.05, lit(b.coat, 0.9));
    c.fillStyle = lit(b.coat, 1.05); c.beginPath(); c.moveTo(-s * 1.12, -0.05); c.bezierCurveTo(-s, -s * 1.25, s, -s * 1.25, s * 1.12, -0.05); if (b.brush) { c.bezierCurveTo(s * 0.95, 0.13, 0.08, 0.2, 0, 0.24); c.bezierCurveTo(-0.08, 0.2, -s * 0.95, 0.13, -s * 1.12, -0.05); } else { c.bezierCurveTo(s * 1.15, 0.2, 0.12, 0.24, 0, 0.24); c.bezierCurveTo(-0.12, 0.24, -s * 1.15, 0.2, -s * 1.12, -0.05); } c.fill();
    c.fillStyle = lit(b.pale, 0.95); if (!b.brush) { c.save(); c.translate(0, 0.14); c.scale(1, 0.77); disc(c, 0, 0, 0.11); c.restore(); } else for (const m of [-1, 1]) { c.beginPath(); c.moveTo(0, 0.24); c.quadraticCurveTo(m * 0.15, 0.17, m * 0.2, 0.03); c.quadraticCurveTo(m * 0.09, 0.08, 0, 0.05); c.fill(); }
    c.fillStyle = lit([20, 14, 12], 1); disc(c, 0, b.brush ? 0.17 : 0.095, b.brush ? 0.034 : 0.024);
    const shine = 1 - step(-8, 0, light.sunElev), blink = Math.sin(t * 2.3 + v.seed * 6) > 0.985 ? 0 : 1; // after dark the eyes give the light back
    for (const m of [-1, 1]) { c.fillStyle = shine > 0.3 ? rgb([206, 222, 150], 0.9 * blink) : lit([24, 16, 10], 1); disc(c, m * 0.095, -0.03, 0.028 + 0.008 * shine); }
  }
  c.restore(); c.restore();
}
function flock(c, v, t, light) {
  c.strokeStyle = c.fillStyle = light.sunElev > 2 ? "rgba(30,32,40,0.72)" : "rgba(14,14,22,0.8)";
  for (let i = 0; i < v.n; i++) {
    const h = Math.sin((i + 1) * 12.9898 + v.seed * 78.233) * 43758.5453, r = h - Math.floor(h), s = v.size * (0.8 + 0.4 * r);
    const back = i * 2.4 * v.size + 3 * v.size, x = v.dir > 0 ? v.w - back : back, y = v.h / 2 + (i % 2 ? 1 : -1) * i * v.size * 0.62 + Math.sin(t * 0.9 + i) * v.size * 0.5;
    const glide = step(0.55, 0.75, Math.sin(t * 0.55 + i * 1.7) * 0.5 + 0.5), up = Math.sin(t * (9 + 2 * r) + i * 2) * (1 - glide) + 0.25 * glide;
    c.save(); c.translate(x, y - up * s * 0.12); c.scale(v.dir, 1);
    c.beginPath(); c.moveTo(s * 0.5, 0); c.quadraticCurveTo(0, -s * 0.16, -s * 0.62, s * 0.02); c.quadraticCurveTo(0, s * 0.16, s * 0.5, 0); c.fill();
    for (const m of [0, 1]) { const a = m ? 0.8 : 1; c.beginPath(); c.moveTo(s * 0.22, -s * 0.03); c.quadraticCurveTo(-s * 0.05 + m * s * 0.25, -s * 0.75 * up * a, -s * 0.38 + m * s * 0.55, -s * 1.15 * up * a); c.quadraticCurveTo(-s * 0.3 + m * s * 0.2, -s * 0.4 * up * a, -s * 0.2, s * 0.02); c.fill(); }
    c.restore();
  }
}
function plane(c, v, t, light) {
  const dark = light.sunElev < -4, x = v.dir > 0 ? v.w - 8 : 8, y = v.h / 2;
  if (!dark) {
    const g = c.createLinearGradient(x, 0, v.dir > 0 ? 0 : v.w, 0); g.addColorStop(0, "rgba(255,255,255,0.5)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.beginPath(); c.moveTo(x - v.dir * 6, y - 0.5); c.lineTo(v.dir > 0 ? 0 : v.w, y + 1); c.lineTo(v.dir > 0 ? 0 : v.w, y + 4); c.lineTo(x - v.dir * 6, y + 0.7); c.fill();
    c.fillStyle = "rgba(246,243,236,0.9)"; disc(c, x, y, 1.4);
    return;
  }
  c.fillStyle = "rgba(255,74,61,0.85)"; disc(c, x, y, 1.2);
  const beat = t % 1.3; if (beat < 0.2) { c.fillStyle = `rgba(255,255,255,${beat < 0.06 ? beat / 0.06 : (0.2 - beat) / 0.14})`; disc(c, x + 4 * v.dir, y, 1.7); }
}
// Draw it, t seconds in, on a canvas v.w by v.h that placeOf puts where it belongs. light: { sunElev, calm }.
function drawVisit(c, v, t, light) {
  c.clearRect(0, 0, v.w, v.h);
  if (BEASTS[v.kind]) beast(c, v, t, light); else if (v.kind === "birds") flock(c, v, t, light); else plane(c, v, t, light);
}
