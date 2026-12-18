// Compare the wallpaper's own Sun and Moon (astro.js, run by the same engine
// that runs it on the desktop) with stored ephemeris values, print how far
// apart they are, and fail outside the bounds the README states.
//
//   qml --apptype core astro-check.qml      (reference.js is made by the check)
import QtQml
import "contents/ui/astro.js" as Astro
import "reference.js" as Reference

QtObject {
    // The bounds: degrees for places and heights, a fraction for the lit part.
    readonly property var allowed: ({ "Sun, place": 0.03, "Sun, height": 0.03, "Moon, place": 0.1, "Moon, height": 0.1, "Moon, lit part": 0.005 })

    function apart(ra1, dec1, ra2, dec2) {   // angle between two directions, degrees
        const r = Math.PI / 180;
        const c = Math.sin(dec1 * r) * Math.sin(dec2 * r) + Math.cos(dec1 * r) * Math.cos(dec2 * r) * Math.cos((ra1 - ra2) * r);
        return Math.acos(Math.max(-1, Math.min(1, c))) / r;
    }
    function run() {
        const worst = {}, sum = {};
        const note = (k, v) => { worst[k] = Math.max(worst[k] || 0, v); sum[k] = (sum[k] || 0) + v; };
        const rows = Reference.REF.rows;
        for (const row of rows) {
            const when = new Date(row[0] * 1000);
            const s = Astro.sun(when, row[1], row[2]), m = Astro.moon(when, row[1], row[2]);
            note("Sun, place", apart(s.ra, s.dec, row[3], row[4]));
            note("Sun, height", Math.abs(s.elev - row[5]));
            note("Moon, place", apart(m.ra, m.dec, row[6], row[7]));
            note("Moon, height", Math.abs(m.elev - row[8]));
            note("Moon, lit part", Math.abs(m.lit - row[9]));
        }
        let bad = 0;
        console.log("against " + Reference.REF.source + ", " + rows.length + " random moments and places:");
        for (const k in allowed) {
            const ok = worst[k] <= allowed[k];
            if (!ok) bad++;
            console.log("  " + k + ": mean " + (sum[k] / rows.length).toFixed(4) + ", worst " + worst[k].toFixed(4)
                        + (ok ? "  (allowed " : "  OUTSIDE (allowed ") + allowed[k] + ")");
        }
        Qt.exit(bad || rows.length < 1000 ? 1 : 0);
    }
    property Timer start: Timer { interval: 0; running: true; onTriggered: run() }
}
