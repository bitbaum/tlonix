// Molecules among the stars: real structures (molecules.js), each drawn as a
// constellation of its own. None, one, now and then two at a time; each
// appears somewhere in the free sky, drifts for a few minutes while it turns
// in three dimensions about an axis that itself wanders, and fades out.
// Atoms are drawn exactly as faint stars are, on the curve the named stars
// follow (carbon as a star of magnitude 4.2, other atoms 3, the heavy ones
// 2.6), bonds as hairlines no brighter than a constellation's lines. Beneath
// it stands its name (the body's own molecules by their real ones, in the
// language of the computer; the others by the name they go by here), as faint as the figure, and coming and going with
// it; under a pointer it is plain. (On Plasma's desktop no pointer reaches the
// wallpaper, so a name that waited for one was never seen.)
//
// The same thing as on the website: its js/molecules.js, with the numbers of
// its sky-spec.js (`mol` for the coming and going, `stars` for the brightness).
import QtQuick
import "molecules.js" as Mol

Item {
    id: mols

    // Seconds, from whoever owns the clock; a visit's whole life is counted in it.
    property real time: 0
    // true: hold still (reduced motion, or a computer that cannot keep pace): at most one, not moving.
    property bool still: false
    // How much larger than usual the name is written, for somebody who reads larger letters.
    property real letters: 1
    // true: every choice comes from `seed`, so a picture of one moment can be made twice.
    property bool fixed: false
    property int seed: 0
    // Where they may go, in this item's coordinates, and what they keep clear of: [[x, y, radius], ...].
    property rect zone: Qt.rect(0, 0, width, height)
    property var avoid: []
    // How many are in view; whoever draws the sky draws it a little more often while one is.
    readonly property int count: visible ? (lanes[0] ? 1 : 0) + (lanes[1] ? 1 : 0) : 0

    // ── the numbers (the website's sky-spec.js, `mol`) ──────────────────
    readonly property real bondAlpha: 0.15
    readonly property real small: 1.35                 // a small one is drawn a third larger, or it is a speck
    readonly property real apart: 44                   // pixels kept free between two of them, the names included
    readonly property real nameAlpha: 0.38             // the name, when nobody points at it
    readonly property real hotAlpha: 2                 // under the pointer: twice as bright
    readonly property real twinkle: 0.12
    readonly property real tremor: 0.35
    readonly property real perspective: 0.12
    readonly property real depthDim: 0.45
    readonly property var turnSeconds: [150, 330]
    readonly property var visitSeconds: [150, 420]
    readonly property real fade: 0.14
    readonly property var travel: [0.18, 0.45]
    readonly property var gapSeconds: [12, 60]
    readonly property var firstOdds: [0.9, 0.2]
    // a star's size and brightness by magnitude: magnitude 1 plainly bright, 3 easily seen, 4 to 5 faint
    function atomRadius(mag) { return Math.max(0.7, 2.1 - 0.36 * mag); }
    function atomAlpha(mag) { return Math.max(0.15, Math.min(1, 1 - (mag - 1) * 0.155)); }
    function magOf(el) { return el === "C" ? 4.2 : el === "P" || el === "S" || el === "Cl" || el === "Br" ? 2.6 : 3; }
    readonly property real unit: Math.max(11, Math.min(20, Math.min(width, height) * 0.022))   // a bond, in pixels

    function called(v) {
        const n = v.m.names, l = Qt.locale().name;
        return n ? n[l.replace("_", "-")] || n[l.slice(0, 2)] || (l.slice(0, 2) === "pt" ? n["pt-BR"] : "") || v.name : v.name;
    }

    // ── chance ──────────────────────────────────────────────────────────
    property var rnd: null
    function mulberry(a) {
        return function () {
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    // The hour's seed proposes, chance disposes; a fixed picture takes the seed alone.
    function chance() { return fixed ? rnd() : Math.random(); }
    function between(r) { return r[0] + chance() * (r[1] - r[0]); }

    // ── the visits: two lanes, each empty ({ next }) or holding one ──────
    property var lanes: [null, null]
    property var waits: [0, 0]
    property var recent: []
    function pick() {
        const names = Object.keys(Mol.MOLECULES).filter(k => !(lanes[0] && lanes[0].name === k) && !(lanes[1] && lanes[1].name === k));
        const fresh = names.filter(k => recent.indexOf(k) < 0), pool = fresh.length ? fresh : names;
        const k = pool[Math.floor((chance() < 0.33 ? chance() : rnd()) * pool.length)];
        recent.push(k);
        if (recent.length > Object.keys(Mol.MOLECULES).length - 4) recent.shift();   // everyone has a turn before anyone has a second
        return k;
    }
    // How far a figure of radius r at x, y stays from everything it must not cross (negative: on top of one).
    function clear(x, y, r) {
        let c = 1e9;
        for (let i = 0; i < avoid.length; i++) c = Math.min(c, Math.hypot(avoid[i][0] - x, avoid[i][1] - y) - avoid[i][2] - r);
        return c;
    }
    function spin() {
        // a random orientation to begin with (a uniform quaternion), and an axis that wanders
        const u1 = rnd(), u2 = rnd() * 6.2832, u3 = rnd() * 6.2832, a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
        const [p0, p1] = turnSeconds;
        return {
            q: [a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3)],
            ph: [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], w: [0.011 + rnd() * 0.02, 0.013 + rnd() * 0.02, 0.009 + rnd() * 0.02],
            speed: (6.2832 / (p0 + rnd() * (p1 - p0))) * (rnd() < 0.5 ? -1 : 1)
        };
    }
    function turn(s, t, dt) {
        const ax = Math.sin(t * s.w[0] + s.ph[0]), ay = Math.sin(t * s.w[1] + s.ph[1]), az = Math.cos(t * s.w[2] + s.ph[2]);
        const l = Math.hypot(ax, ay, az) || 1, h = (s.speed * dt) / 2, sh = Math.sin(h) / l;
        const r = [ax * sh, ay * sh, az * sh, Math.cos(h)], [x, y, z, w] = s.q;
        const q = [r[3] * x + r[0] * w + r[1] * z - r[2] * y, r[3] * y - r[0] * z + r[1] * w + r[2] * x,
                   r[3] * z + r[0] * y - r[1] * x + r[2] * w, r[3] * w - r[0] * x - r[1] * y - r[2] * z];
        const n = Math.hypot(q[0], q[1], q[2], q[3]);
        s.q = [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
    }
    function start(lane, t, age) {
        const name = pick(), m = Mol.MOLECULES[name], z = zone;
        const u = Math.min(unit * (m.ext < 6 ? small : 1), Math.min(z.width, z.height) * 0.42 / m.ext);
        const r = m.ext * u * 1.1, dur = between(visitSeconds), len = between(travel) * Math.max(80, z.width);
        // the best of a dozen paths: the one that keeps farthest from everything along its way
        let best = null;
        for (let i = 0; i < 12; i++) {
            const sx = z.x + r + (chance() * 0.3 + rnd() * 0.7) * Math.max(1, z.width - 2 * r);
            const sy = z.y + r + (chance() * 0.3 + rnd() * 0.7) * Math.max(1, z.height - 2 * r);
            const th = rnd() * 6.2832;
            const ex = Math.min(z.x + z.width - r, Math.max(z.x + r, sx + Math.cos(th) * len));
            const ey = Math.min(z.y + z.height - r, Math.max(z.y + r, sy + Math.sin(th) * len * 0.5));
            let c = 1e9, o = lanes[1 - lane], free = true;
            // the one already there: its whole way, the name included, is left to it
            if (o) for (let k = 0; k <= 4; k++) for (let j = 0; j <= 4; j++)
                if (Math.hypot(o.sx + (o.ex - o.sx) * j / 4 - sx - (ex - sx) * k / 4, o.sy + (o.ey - o.sy) * j / 4 - sy - (ey - sy) * k / 4) < o.r + r + apart) free = false;
            if (!free) continue;
            for (let k = 0; k <= 4; k++) c = Math.min(c, clear(sx + (ex - sx) * k / 4, sy + (ey - sy) * k / 4, r * 0.8));
            if (!best || c > best.c) best = { sx: sx, sy: sy, ex: ex, ey: ey, c: c };
        }
        if (!best || best.c < -r * 0.3) { recent.splice(recent.lastIndexOf(name), 1); waits[lane] = t + between(gapSeconds); return; }       // no clear sky for it now: wait, and keep its turn
        const vib = [];
        for (let i = 0; i < m.el.length; i++) vib.push([rnd() * 6.3, rnd() * 6.3, 1.3 + rnd() * 1.6]);
        const v = { name: name, m: m, u: u, r: r, t0: t - age * dur, dur: dur, sx: best.sx, sy: best.sy, ex: best.ex, ey: best.ey,
                    spin: spin(), vib: vib, x: best.sx, y: best.sy, a: 0, last: t };
        const l = lanes.slice(); l[lane] = v; lanes = l;
    }
    function begin() {
        rnd = mulberry((Math.imul(seed + 1, 2654435761) >>> 0) ^ 40503);
        lanes = [null, null]; recent = [];
        const t = time;
        if (still) { if (rnd() < 0.7) start(0, t, 0.5); }
        else {
            if (rnd() < firstOdds[0]) start(0, t, 0.15 + chance() * 0.6); else waits[0] = t + 8 + chance() * 62;
            if (rnd() < firstOdds[1]) start(1, t, chance() * 0.4); else waits[1] = t + between(gapSeconds) * 2;
        }
        step();
    }
    // Advance: fade, drift, turn; retire the finished and invite the next.
    function step() {
        if (!rnd || !visible) return;
        const t = time, s = x => x * x * (3 - 2 * x);
        let changed = false;
        const l = lanes.slice();
        for (let i = 0; i < 2; i++) {
            const v = l[i];
            if (!v) continue;
            const u = (t - v.t0) / v.dur;
            if (u >= 1 || u < 0) { l[i] = null; waits[i] = t + between(gapSeconds); changed = true; continue; }
            const e = s(u);
            v.x = v.sx + (v.ex - v.sx) * e; v.y = v.sy + (v.ey - v.sy) * e;
            v.a = still ? 1 : u < fade ? s(u / fade) : u > 1 - fade ? s((1 - u) / fade) : 1;
            if (!still) turn(v.spin, t, Math.max(0, Math.min(0.6, t - v.last)));
            v.last = t;
        }
        if (changed) lanes = l;
        if (!still) for (let i = 0; i < 2; i++) if (!lanes[i] && t >= waits[i]) start(i, t, 0);
        stepped();
    }
    signal stepped()
    onTimeChanged: step()
    // They begin once there is a sky of some size to be in, and begin again when its size changes.
    Timer { id: settle; interval: 150; onTriggered: if (mols.visible && mols.width > 0 && mols.height > 0) mols.begin() }
    onVisibleChanged: if (visible && !rnd) settle.restart()
    onWidthChanged: settle.restart()
    onHeightChanged: settle.restart()
    Component.onCompleted: settle.restart()

    Repeater {
        model: 2
        delegate: Item {
            id: lane
            required property int index
            readonly property var v: mols.lanes[index]
            readonly property real side: v ? Math.ceil(2 * (v.r + 6)) : 0
            visible: v !== null
            width: side; height: side
            property real there: 0                     // how far it has come out: 0 away, 1 all of it
            function place() { there = v ? v.a : 0; if (v) { x = v.x - side / 2; y = v.y - side / 2; picture.requestPaint(); } }
            onVChanged: place()
            Connections { target: mols; function onStepped() { lane.place(); } }

            HoverHandler { id: pointer }
            readonly property bool hot: pointer.hovered

            property real low: side / 2                // where its lowest star is: the name goes under it
            Canvas {
                id: picture
                anchors.fill: parent
                onPaint: {
                    const g = getContext("2d"), v = lane.v;
                    g.clearRect(0, 0, width, height);
                    if (!v) return;
                    const m = v.m, n = m.el.length, [x, y, z, w] = v.spin.q, t = mols.time, tr = mols.still ? 0 : mols.tremor;
                    const R = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
                               2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
                    const P = [], c = lane.side / 2, alpha = v.a * (lane.hot ? mols.hotAlpha : 1);
                    for (let i = 0; i < n; i++) {
                        const [a, b, d] = m.xyz[i], [p, q, f] = v.vib[i];
                        const Z = (R[6] * a + R[7] * b + R[8] * d) / m.ext, k = v.u * (1 + mols.perspective * Z);
                        P.push([c + (R[0] * a + R[1] * b + R[2] * d) * k + tr * Math.sin(t * f + p),
                                c - (R[3] * a + R[4] * b + R[5] * d) * k + tr * Math.sin(t * f * 1.13 + q), Z]);    // Z: -1 far .. 1 near
                    }
                    lane.low = P.reduce((a, p) => Math.max(a, p[1]), 0);
                    const depth = Z => 1 - mols.depthDim * (1 - Z) / 2;
                    g.lineCap = "round"; g.lineWidth = 0.7;
                    const gap = Math.min(3.8, v.u * 0.22), off = Math.min(1.7, v.u * 0.1);
                    for (let j = 0; j < m.bonds.length; j++) {
                        const [ia, ib, order] = m.bonds[j], A = P[ia], B = P[ib], d = Math.hypot(B[0] - A[0], B[1] - A[1]);
                        if (d < gap * 2.2) continue;                     // end-on: nothing left to draw between the two stars
                        const k = gap / d, nx = -(B[1] - A[1]) / d * off, ny = (B[0] - A[0]) / d * off;
                        g.strokeStyle = Qt.rgba(214 / 255, 222 / 255, 245 / 255, Math.min(1, mols.bondAlpha * alpha * depth((A[2] + B[2]) / 2)));
                        const sides = order === 2 ? [1, -1] : [0];
                        for (let s = 0; s < sides.length; s++) {
                            g.beginPath();
                            g.moveTo(A[0] + (B[0] - A[0]) * k + nx * sides[s], A[1] + (B[1] - A[1]) * k + ny * sides[s]);
                            g.lineTo(B[0] - (B[0] - A[0]) * k + nx * sides[s], B[1] - (B[1] - A[1]) * k + ny * sides[s]);
                            g.stroke();
                        }
                    }
                    for (let i = 0; i < n; i++) {
                        const [p, q, f] = v.vib[i], mag = mols.magOf(m.el[i]);
                        const flick = mols.still ? 0.9 : 1 - mols.twinkle + mols.twinkle * Math.sin(t * f * 0.8 + p) * Math.sin(t * f * 0.3 + q * 2);
                        g.fillStyle = Qt.rgba(242 / 255, 245 / 255, 1, Math.min(1, mols.atomAlpha(mag) * flick * alpha * depth(P[i][2])));
                        g.beginPath(); g.arc(P[i][0], P[i][1], mols.atomRadius(mag), 0, 6.2832); g.fill();
                    }
                }
            }
            onHotChanged: picture.requestPaint()
            Text {
                anchors.horizontalCenter: parent.horizontalCenter
                y: lane.low + 12
                text: lane.v ? mols.called(lane.v) : ""
                color: "#d6def5"
                font.family: "Cormorant"               // the serif of the clock and the mark
                font.pixelSize: Math.round(16 * mols.letters)
                font.italic: true
                font.letterSpacing: 1.2
                opacity: lane.there * (lane.hot ? 0.85 : mols.nameAlpha)
            }
        }
    }
}
