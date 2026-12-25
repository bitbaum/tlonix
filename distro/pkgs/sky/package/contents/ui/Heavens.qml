// The stars, the constellations and the planets, where they are now: every
// star an eye can see (the Yale Bright Star Catalogue to magnitude 6.5), the 88
// figures of the IAU and the five planets, the website's own data and
// arithmetic (heavens.js and planets.js, written by scripts/wallpaper-data.mjs).
// Nothing here is scattered at random.
//
// One picture, drawn again when the sky has turned (once a minute).
import QtQuick
import "heavens.js" as Heavens
import "planets.js" as Planets

Item {
    id: heavens

    // Equatorial, of date -> the frame's pixels, or null (Sky.qml, toFrame).
    property var toFrame: null
    // Changes when the sky has turned or the eye has moved.
    property var turned: null
    // The Julian date: precession and the planets.
    property real julian: 2451545
    // The eye is still on its way into a World: only what the figures need.
    property bool moving: false

    readonly property real turning: Math.round(julian)          // precession is the same all day
    readonly property var tilt: Planets.precession(turning)
    function place(ra, dec) {                                   // J2000 -> the frame
        const r = ra * Math.PI / 180, d = dec * Math.PI / 180, m = tilt;
        const x = Math.cos(d) * Math.cos(r), y = Math.cos(d) * Math.sin(r), z = Math.sin(d);
        const X = m[0][0] * x + m[0][1] * y + m[0][2] * z, Y = m[1][0] * x + m[1][1] * y + m[1][2] * z, Z = m[2][0] * x + m[2][1] * y + m[2][2] * z;
        return toFrame(Math.atan2(Y, X) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, Z))) * 180 / Math.PI);
    }
    readonly property var figures: {
        turned;
        const out = [];
        if (!toFrame) return out;
        for (const f of Heavens.FIGURES) {
            const at = f.s.map(s => { const q = place(s[0], s[1]); return q ? [q.x, q.y, s[2], s[3]] : null; });
            if (at.some(p => p)) out.push({ n: f.n, at: at, l: f.l.filter(l => at[l[0]] && at[l[1]]) });
        }
        return out;
    }
    readonly property var planets: {
        turned;
        return toFrame ? Planets.planets(julian).filter(p => p.mag < 3.5).map(p => { const q = toFrame(p.ra, p.dec); return q ? { n: p.name, x: q.x, y: q.y, mag: p.mag } : null; }).filter(p => p) : [];
    }
    // What a molecule keeps clear of: [[x, y, radius], ...].
    readonly property var busy: {
        const out = planets.map(p => [p.x, p.y, 4]);
        for (const f of figures) for (const [ia, ib] of f.l) {
            const a = f.at[ia], b = f.at[ib], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
            for (let i = 0; i <= n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0]);
        }
        return out;
    }

    // as the eye sees a dark sky, and as the website draws them (js/sky-spec.js)
    function radiusOf(mag) { return Math.max(0.85, 2.1 - 0.36 * mag); }   // 0.85: a canvas thins a smaller dot out to nothing
    function alphaOf(mag) { return Math.max(0.15, Math.min(1, 1 - (mag - 1) * 0.155)); }
    function colourOf(bv) { return bv < 0 ? [196, 212, 255] : bv < 0.3 ? [228, 236, 255] : bv < 0.6 ? [248, 246, 240] : bv < 1.0 ? [255, 236, 210] : bv < 1.4 ? [255, 218, 182] : [255, 200, 160]; }
    readonly property var planetColour: ({ Mercury: [236, 226, 214], Venus: [255, 250, 236], Mars: [255, 176, 140], Jupiter: [252, 240, 220], Saturn: [244, 226, 184] })

    onFiguresChanged: stars.requestPaint()
    onMovingChanged: stars.requestPaint()

    Canvas {
        id: stars
        anchors.fill: parent
        onPaint: {
            const g = getContext("2d");
            g.clearRect(0, 0, width, height);
            const dot = (x, y, mag, c, size) => {
                g.fillStyle = Qt.rgba(c[0] / 255, c[1] / 255, c[2] / 255, heavens.alphaOf(mag));
                g.beginPath(); g.arc(x, y, heavens.radiusOf(mag) * size, 0, 6.2832); g.fill();
            };
            if (!heavens.toFrame) return;
            g.lineWidth = 1; g.lineCap = "round"; g.strokeStyle = Qt.rgba(0.85, 0.88, 1, 0.12);
            for (const f of heavens.figures) for (const [ia, ib] of f.l) {
                const a = f.at[ia], b = f.at[ib];
                g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
            }
            // [RA, Dec, magnitude, B-V], one after the other, brightest first
            const F = Heavens.FIELD;
            if (!heavens.moving) for (let i = 0; i < F.length; i += 4) {
                const q = heavens.place(F[i], F[i + 1]);
                if (q && q.x >= 0 && q.x <= width && q.y >= 0 && q.y <= height) dot(q.x, q.y, F[i + 2], heavens.colourOf(F[i + 3]), 1);
            }
            for (const f of heavens.figures) for (const p of f.at) if (p) dot(p[0], p[1], p[2], heavens.colourOf(p[3]), 1);
            for (const p of heavens.planets) dot(p.x, p.y, p.mag, heavens.planetColour[p.n], 1.15);
        }
    }
}
