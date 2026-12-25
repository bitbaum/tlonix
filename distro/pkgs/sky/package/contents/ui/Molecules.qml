// A molecule among the stars: a real structure (molecules.js), drawn as a
// constellation of its own, flat, as a chemist draws it. It keeps that shape:
// it is never turned in depth, bent or shaken. It is pinned to a place among
// the stars, so it moves as they do and no faster: once round in a day.
//
// One at a time, and only in a gap between the figures, the planets, the Moon
// and the emblem; where there is no gap there is none. It comes out slowly,
// stays ten to twenty minutes, fades, and after a while another stands
// somewhere else. No name is written, as none is under a constellation: on the
// website both say theirs when pointed at, and no pointer reaches a wallpaper.
//
// The same thing as on the website: its js/molecules.js, with the numbers of
// its sky-spec.js (`mol`, and `stars` for the brightness).
import QtQuick
import "molecules.js" as Mol

Item {
    id: mols

    // Seconds, from whoever owns the clock.
    property real time: 0
    // true: hold still (reduced motion, or a computer that cannot keep pace): it does not fade, it is there.
    property bool still: false
    // true: every choice comes from `seed`, so a picture of one moment can be made twice.
    property bool fixed: false
    property int seed: 0
    // Where it may stand, and what it keeps clear of: [[x, y, radius], ...].
    property rect zone: Qt.rect(0, 0, width, height)
    property var busy: []
    // A place in the frame <-> a direction among the stars (Sky.qml). `turned` changes when the sky has turned.
    property var toFrame: null
    property var fromFrame: null
    property var turned: null
    // The one in view: { name, m, pin, tilt, unit, r, t0, stay }, or null; and how far it has come out, 0 to 1.
    property var guest: null
    property real there: 0
    readonly property string named: guest ? guest.name : ""

    readonly property real unit: Math.max(22, Math.min(34, Math.min(width, height) * 0.036))   // a bond, in pixels
    readonly property real unitLeast: 13
    readonly property real clear: 16
    readonly property int tries: 160
    readonly property var sizes: [1, 0.8, 0.65]
    readonly property real tilt: 0.6
    readonly property var staySeconds: [600, 1200]
    readonly property real fadeSeconds: 12
    readonly property var gapSeconds: [60, 180]
    function magOf(el) { return el === "C" ? 2.2 : el === "P" || el === "S" || el === "Cl" || el === "Br" ? 1.5 : 1.8; }

    property var rnd: null
    property real next: 0
    property var recent: []
    property int missed: 0
    function mulberry(a) {
        return function () {
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function between(r) { return r[0] + rnd() * (r[1] - r[0]); }
    function unitFor(m) { return Math.min(unit, Math.min(zone.width, zone.height) * 0.46 / m.ext); }
    function pick() {
        const names = Object.keys(Mol.MOLECULES).filter(k => unitFor(Mol.MOLECULES[k]) >= unitLeast);
        if (!names.length) return "";
        const waiting = names.filter(k => recent.indexOf(k) < 0);
        if (!waiting.length) recent = [];                        // everyone has had a turn
        const pool = waiting.length ? waiting : names, k = pool[Math.floor(rnd() * pool.length)];
        recent.push(k);
        return k;
    }
    // Where its atoms stand: moved, turned and sized, all of them alike.
    function points(m, x, y, angle, u) {
        const c = Math.cos(angle) * u, s = Math.sin(angle) * u;
        return m.xy.map(p => [x + p[0] * c - p[1] * s, y - p[0] * s - p[1] * c]);
    }
    // How far the nearest thing is from any of these points; -1 when nearer than `least`.
    function room(P, least) {
        let c = 1e9;
        for (const p of P) for (const b of busy) {
            const d = Math.hypot(b[0] - p[0], b[1] - p[1]) - b[2];
            if (d < least) return -1;
            if (d < c) c = d;
        }
        return c;
    }
    function start(age) {
        const name = pick();
        if (!name) { next = time + 60; return; }
        const m = Mol.MOLECULES[name], z = zone;
        let best = null, u = 0, r = 0;
        for (const size of sizes) {                              // a smaller gap takes a smaller figure
            if (best || unitFor(m) * size < unitLeast) break;
            u = unitFor(m) * size; r = m.ext * u;
          for (let i = 0; i < tries; i++) {                        // the widest gap out of many places and tilts
            const x = z.x + r + rnd() * Math.max(0, z.width - 2 * r), y = z.y + r + rnd() * Math.max(0, z.height - 2 * r), a = (rnd() - 0.5) * 2 * tilt;
            const P = points(m, x, y, a, u), c = room(P.concat(m.bonds.map(b => [(P[b[0]][0] + P[b[1]][0]) / 2, (P[b[0]][1] + P[b[1]][1]) / 2])), clear);
            if (c >= 0 && (!best || c > best.c)) best = { x: x, y: y, a: a, c: c };
          }
        }
        const pin = best && [fromFrame(best.x, best.y), fromFrame(best.x, best.y - 20)];
        if (!pin || !pin[0] || !pin[1]) { next = time + (++missed % 6 ? 1 : between(gapSeconds) / 4); return; }   // no gap for this one now: another soon
        missed = 0;
        guest = { name: name, m: m, pin: pin, tilt: best.a, unit: u, r: r, t0: time - age, stay: between(staySeconds) };
        moved();
        step();
    }
    function leave(wait) { guest = null; there = 0; next = time + wait; }
    // The sky has turned: it goes along, and leaves when its place is taken or gone.
    function moved() {
        if (!guest) return;
        const c = toFrame(guest.pin[0][0], guest.pin[0][1]), n = toFrame(guest.pin[1][0], guest.pin[1][1]), z = zone;
        if (!c || !n || c.x < z.x || c.x > z.x + z.width || c.y < z.y || c.y > z.y + z.height) { leave(2); return; }
        const angle = guest.tilt + Math.atan2(c.x - n.x, c.y - n.y);
        if (room(points(guest.m, c.x, c.y, angle, guest.unit), clear / 3) < 0) { leave(2); return; }
        picture.x = c.x - picture.width / 2; picture.y = c.y - picture.height / 2;
        if (picture.angle !== angle) { picture.angle = angle; picture.requestPaint(); }
    }
    function step() {
        if (!rnd || !visible) return;
        if (!guest) { if (time >= next) start(0); return; }
        const age = time - guest.t0;
        if (age >= guest.stay || age < 0) { leave(between(gapSeconds)); return; }
        const k = Math.max(0, Math.min(1, age / fadeSeconds, (guest.stay - age) / fadeSeconds));
        there = still ? 1 : k * k * (3 - 2 * k);
    }
    function begin() {
        rnd = mulberry((Math.imul(seed + 1, 2654435761) >>> 0) ^ 40503);
        guest = null; recent = [];
        start(fadeSeconds);                                      // the first is there with the sky
    }
    onTimeChanged: step()
    onTurnedChanged: Qt.callLater(moved)
    // They begin once there is a sky of some size to be in, and begin again when its size changes.
    Timer { id: settle; interval: 150; onTriggered: if (mols.visible && mols.width > 0 && mols.height > 0) mols.begin() }
    onVisibleChanged: if (visible && !rnd) settle.restart()
    onWidthChanged: settle.restart()
    onHeightChanged: settle.restart()
    Component.onCompleted: settle.restart()

    Canvas {
        id: picture
        property real angle: 0
        readonly property var v: mols.guest
        width: v ? Math.ceil(2 * (v.r + 8)) : 0; height: width
        visible: v !== null
        opacity: mols.there
        onVChanged: requestPaint()
        onPaint: {
            const g = getContext("2d");
            g.clearRect(0, 0, width, height);
            if (!v) return;
            const m = v.m, P = mols.points(m, width / 2, height / 2, angle, v.unit);
            const gap = Math.min(4.5, v.unit * 0.18), off = Math.min(2, v.unit * 0.075);
            g.lineCap = "round"; g.lineWidth = 1; g.strokeStyle = Qt.rgba(0.85, 0.88, 1, 0.17);
            for (const [ia, ib, order] of m.bonds) {
                const a = P[ia], b = P[ib], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
                const kx = (b[0] - a[0]) / d * gap, ky = (b[1] - a[1]) / d * gap, nx = -(b[1] - a[1]) / d * off, ny = (b[0] - a[0]) / d * off;
                for (const s of order === 2 ? [1, -1] : [0]) {
                    g.beginPath(); g.moveTo(a[0] + kx + nx * s, a[1] + ky + ny * s); g.lineTo(b[0] - kx + nx * s, b[1] - ky + ny * s); g.stroke();
                }
            }
            P.forEach((p, i) => {
                const mag = mols.magOf(m.el[i]);
                g.fillStyle = Qt.rgba(242 / 255, 245 / 255, 1, Math.max(0.15, Math.min(1, 1 - (mag - 1) * 0.155)));
                g.beginPath(); g.arc(p[0], p[1], Math.max(0.7, 2.1 - 0.36 * mag), 0, 6.2832); g.fill();
            });
        }
    }
}
