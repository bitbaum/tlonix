// Tlonix Sky: everything but the Plasma wrapper, so a test harness can render it.
// Light follows the real sun over `lat`/`lon`. With `weather` on, the weather is
// live from Open-Meteo: no key, the only network call this wallpaper makes, and
// the only thing it sends is the place rounded to 0.1 degree (a cell about
// eleven kilometres wide). Night and day are a clean cut at the same moment the
// Tlonix Day and Tlonix Night colour schemes switch.
import QtQuick
import QtQuick.Shapes
import QtQuick.Effects
import "astro.js" as Astro
import "molecules.js" as Mol
import "stars.js" as Stars

Item {
    id: sky

    // The place, in degrees north and east. Whoever shows a Sky sets it
    // (main.qml: from the time zone or the settings, and no Sky at all when
    // neither gives one).
    property real lat: 0
    property real lon: 0
    // false: never ask the network for anything.
    property bool weather: true
    property bool animate: true
    // Previews: a fixed moment / weather instead of now / live.
    property var at: null
    property string forceWeather: ""
    // A painted World (url of a PNG whose sky is transparent); "" = drawn forest.
    property string world: ""
    property string forceVisitor: ""

    // What is drawn while the weather is not known (switched off, offline, or
    // not answered yet): a calm sky with a few clouds, so the sun, the moon and
    // the stars stay visible. Nothing is invented beyond that.
    readonly property var calm: ({ code: 1, cloud: 0.3, temp: NaN, wind: 0.1, label: "" })
    property var wx: calm
    readonly property var weatherNow: forceWeather ? presetWeather(forceWeather) : (weather ? wx : calm)
    property real clock: 0
    property var now: at ? at : new Date()

    // ── sun & moon (astro.js: checked against an ephemeris by the build) ──
    // Hour angle -> x across the screen (east left, west right); elevation -> y.
    // This is a drawing, not a projection: the Sun and the Moon are at their
    // real height and on their real side of the sky, on a scale that fits a
    // screen.
    function skyPos(ha, elev) {
        return Qt.point(0.5 + Math.max(-1, Math.min(1, ha / 110)) * 0.38,
                        0.70 - Math.max(-0.1, Math.min(1, elev / 35)) * 0.62);
    }

    readonly property var sun: Astro.sun(now, lat, lon)
    readonly property var moon: Astro.moon(now, lat, lon)
    readonly property real phase: moon.phase
    readonly property real moonHa: moon.ha
    readonly property real moonElev: moon.elev
    readonly property bool isDay: sun.elev > 3
    readonly property real lstDeg: Astro.lst(Astro.julian(now), lon)

    // ── palette by solar elevation ───────────────────────────────────────
    readonly property var nightKeys: [
        [-18, [6, 6, 7], [247, 147, 26, .06], [58, 74, 107, .07], [255, 255, 255, .045]],
        [-7, [11, 13, 18], [247, 147, 26, .10], [84, 108, 160, .16], [255, 255, 255, .055]],
        [-1, [20, 14, 11], [255, 122, 26, .26], [118, 92, 160, .12], [255, 255, 255, .06]],
        [3, [40, 24, 15], [255, 130, 34, .36], [150, 96, 120, .14], [255, 255, 255, .05]]]
    readonly property var dayKeys: [
        [3, [246, 233, 218], [255, 150, 50, .26], [255, 205, 165, .28], [0, 0, 0, .05]],
        [10, [245, 237, 227], [247, 147, 26, .18], [255, 214, 170, .24], [0, 0, 0, .05]],
        [24, [245, 244, 241], [247, 147, 26, .09], [201, 214, 232, .20], [0, 0, 0, .045]]]
    function lerp(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
    function paletteAt(e) {
        const K = e > 3 ? dayKeys : nightKeys;
        e = Math.max(K[0][0], Math.min(K[K.length - 1][0], e));
        for (let i = 0; i < K.length - 1; i++) {
            if (e <= K[i + 1][0]) {
                let t = (e - K[i][0]) / (K[i + 1][0] - K[i][0]);
                t = t * t * (3 - 2 * t);
                return [1, 2, 3, 4].map(j => lerp(K[i][j], K[i + 1][j], t));
            }
        }
        const L = K[K.length - 1];
        return [L[1], L[2], L[3], L[4]];
    }
    readonly property var pal: {
        const p = paletteAt(sun.elev);
        // Overcast, mist and falling weather grey the day a little.
        const grey = isDay ? 0.10 * weatherNow.cloud + 0.06 * (rain + snow + fog) : 0;
        p[0] = p[0].map(v => v * (1 - grey) + 200 * grey);
        p[1][3] *= 1 - 0.6 * Math.max(weatherNow.cloud - 0.3, 0);   // the sun glow dims under cloud
        return p;
    }
    function v4(c, a) { return Qt.vector4d(c[0] / 255, c[1] / 255, c[2] / 255, a === undefined ? c[3] : a); }

    // ── weather ──────────────────────────────────────────────────────────
    readonly property real rain: { const c = weatherNow.code; return (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95 ? ([51, 56, 61, 80].indexOf(c) >= 0 ? 0.45 : [53, 63, 81, 66].indexOf(c) >= 0 ? 0.7 : 1.0) : 0; }
    readonly property real snow: { const c = weatherNow.code; return (c >= 71 && c <= 77) || c === 85 || c === 86 ? ([71, 77, 85].indexOf(c) >= 0 ? 0.5 : c === 73 ? 0.75 : 1.0) : 0; }
    readonly property real fog: weatherNow.code === 45 || weatherNow.code === 48 ? 1 : 0
    readonly property var labels: ({ 0: "clear", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "fog",
        51: "light drizzle", 53: "drizzle", 55: "heavy drizzle", 56: "freezing drizzle", 57: "freezing drizzle",
        61: "light rain", 63: "rain", 65: "heavy rain", 66: "freezing rain", 67: "freezing rain",
        71: "light snow", 73: "snow", 75: "heavy snow", 77: "snow grains", 80: "showers", 81: "showers", 82: "heavy showers",
        85: "snow showers", 86: "snow showers", 95: "thunderstorm", 96: "thunderstorm", 99: "thunderstorm" })
    function presetWeather(w) {
        const P = { clear: [0, 0.05, 0.05], clouds: [3, 0.85, 0.15], wind: [1, 0.35, 0.8], mist: [45, 0.6, 0.05],
                    rain: [63, 0.9, 0.3], snow: [73, 0.85, 0.15] }[w] || [2, 0.5, 0.1];
        return { code: P[0], cloud: P[1], wind: P[2], temp: 4, label: labels[P[0]] };
    }
    function fetchWeather() {
        const x = new XMLHttpRequest();
        if (!weather) return;
        const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(1) + "&longitude=" + lon.toFixed(1)
                  + "&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m";
        x.onreadystatechange = function () {
            if (x.readyState !== XMLHttpRequest.DONE || x.status !== 200) return;
            try {
                const c = JSON.parse(x.responseText).current;
                wx = { code: c.weather_code, cloud: c.cloud_cover / 100, temp: c.temperature_2m,
                       wind: Math.min(1, c.wind_speed_10m / 45), label: labels[c.weather_code] || "" };
            } catch (e) { /* keep the last good weather */ }
        };
        x.open("GET", url);
        x.send();
    }
    Timer { interval: 15 * 60 * 1000; running: sky.weather && !sky.at && !sky.forceWeather; repeat: true; triggeredOnStart: true; onTriggered: sky.fetchWeather() }
    // A new place is a new sky: ask again, a moment after the place settles.
    Timer { id: moved; interval: 2000; onTriggered: sky.fetchWeather() }
    onLatChanged: if (weather && !at && !forceWeather) moved.restart()
    onLonChanged: if (weather && !at && !forceWeather) moved.restart()

    // ── clocks: fast only while something falls; still for reduced motion ──
    readonly property bool busy: rain > 0 || snow > 0 || weatherNow.wind > 0.5
    Timer {
        interval: sky.busy ? 33 : 200
        running: sky.animate && sky.visible
        repeat: true
        onTriggered: sky.clock += interval / 1000
    }
    Timer { interval: 60 * 1000; running: !sky.at; repeat: true; onTriggered: sky.now = new Date() }

    // ── the sky ─────────────────────────────────────────────────────────
    // Always underneath: if the shader cannot run, the hour's surface remains.
    Rectangle {
        anchors.fill: parent
        color: Qt.rgba(sky.pal[0][0] / 255, sky.pal[0][1] / 255, sky.pal[0][2] / 255, 1)
        Behavior on color { ColorAnimation { duration: 120000 } }
    }
    // ── the real night sky, drawn as one layer the shader puts behind the
    //    trees and under the clouds: constellations where they are right now,
    //    the Milky Way along the real galactic plane, tonight's molecule ──────
    function project(alt, az) {          // facing south: east on the left, west on the right
        if (alt < -1 || az < 70 || az > 290) return null;
        return Qt.point((az - 90) / 180 * width, (0.70 - alt / 80 * 0.66) * height);
    }
    readonly property var starPts: {
        const out = {};
        for (const k in Stars.STARS) {
            const s = Stars.STARS[k];
            const h = Stars.altaz(s[0], s[1], lat, lstDeg);
            const q = project(h[0], h[1]);
            if (q) out[k] = [q.x, q.y, s[2]];
        }
        return out;
    }
    readonly property var starList: Object.keys(starPts).map(k => starPts[k])
    readonly property var lineList: Stars.LINES.filter(l => starPts[l[0]] && starPts[l[1]]).map(l => [starPts[l[0]], starPts[l[1]]])
    readonly property var milkyWay: {
        const segs = []; let cur = [];
        for (let l = 0; l <= 360; l += 4) {
            const g = Stars.galactic(l % 360);
            const h = Stars.altaz(g[0], g[1], lat, lstDeg);
            const q = h[0] > -8 && h[1] > 50 && h[1] < 310 ? Qt.point((h[1] - 90) / 180 * width, (0.70 - h[0] / 80 * 0.66) * height) : null;
            if (q) cur.push(q); else if (cur.length) { if (cur.length > 1) segs.push(cur); cur = []; }
        }
        if (cur.length > 1) segs.push(cur);
        return segs;
    }
    Item {
        id: skyLayer
        anchors.fill: parent
        Repeater {
            model: sky.lineList
            delegate: Shape {
                required property var modelData
                anchors.fill: parent
                ShapePath {
                    strokeColor: Qt.rgba(0.85, 0.88, 1.0, 0.09); strokeWidth: 1; fillColor: "transparent"
                    startX: modelData[0][0]; startY: modelData[0][1]
                    PathLine { x: modelData[1][0]; y: modelData[1][1] }
                }
            }
        }
        Repeater {
            model: sky.starList
            delegate: Rectangle {
                required property var modelData
                required property int index
                readonly property real r: Math.max(0.9, 2.6 - modelData[2] * 0.55)
                width: r * 2; height: r * 2; radius: r
                x: modelData[0] - r; y: modelData[1] - r
                color: modelData[2] < 0.6 ? "#fff4e6" : "#eef2ff"
                readonly property real appear: Math.max(0, Math.min(1, (-sky.sun.elev - (3 + (modelData[2] + 1.5) * 1.8)) / 3))
                opacity: appear * Math.min(1, 1.05 - modelData[2] * 0.17) * (0.85 + 0.15 * Math.sin(sky.clock * 0.9 + index))
            }
        }
    Item {
        id: mol
        visible: opacity > 0
        opacity: sky.sun.elev < -8 && sky.weatherNow.cloud < 0.5 && sky.fog === 0 ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: 120000 } }
        readonly property real bond: sky.height * 0.024
        // Away from the moon: whichever upper side it is not on.
        x: (shader.moonPos.x < 0.5 ? 0.78 : 0.2) * sky.width
        y: sky.height * 0.22
        rotation: (sky.dayIndex * 47) % 360
        function at(name) {
            const a = sky.molecule.a;
            for (let i = 0; i < a.length; i++) if (a[i][0] === name) return Qt.point(a[i][1] * bond, -a[i][2] * bond);
            return Qt.point(0, 0);
        }
        Repeater {
            model: sky.molecule.b
            delegate: Shape {
                required property var modelData
                readonly property point p1: mol.at(modelData[0])
                readonly property point p2: mol.at(modelData[1])
                ShapePath {
                    strokeColor: Qt.rgba(1, 1, 1, 0.07); strokeWidth: 1; fillColor: "transparent"
                    startX: p1.x; startY: p1.y
                    PathLine { x: p2.x; y: p2.y }
                }
            }
        }
        Repeater {
            model: sky.molecule.a
            delegate: Rectangle {
                required property var modelData
                required property int index
                readonly property real r: modelData[0].length <= 2 && modelData[0] !== "C4" && modelData[0][0] !== "C" ? 1.6 : 1.1
                width: r * 2; height: r * 2; radius: r
                x: modelData[1] * mol.bond - r; y: -modelData[2] * mol.bond - r
                color: "#fff8ee"
                opacity: 0.45 + 0.3 * Math.sin(sky.clock * (0.4 + (index % 5) * 0.13) + index)
            }
        }
    }
    }
    Image { id: moonImg; source: "../art/moon.png"; visible: false; smooth: true; mipmap: true }
    // No borrowed figures: the clouds morph on their own (an empty layer keeps
    // the shader's input valid).
    Item { id: figLayer; anchors.fill: parent }
    ShaderEffectSource { id: figSrc; sourceItem: figLayer; hideSource: true; live: true }
    Image { id: worldImg; source: sky.world; visible: false; asynchronous: true; smooth: true; mipmap: true }
    ShaderEffectSource { id: skySrc; sourceItem: skyLayer; hideSource: true; live: true }

    ShaderEffect {
        id: shader
        anchors.fill: parent
        layer.enabled: true          // re-rendered only when a sky value changes
        property size res: Qt.size(width, height)
        property real t: sky.clock + 1000
        property real sunElev: sky.sun.elev
        property point sunPos: sky.skyPos(sky.sun.ha, sky.sun.elev)
        property point moonPos: sky.skyPos(sky.moonHa, sky.moonElev)
        property real moonPhase: sky.phase
        property real moonAlpha: sky.moonElev > 1 ? Math.max(0, 1 - sky.weatherNow.cloud * 0.8) * (sky.isDay ? 0.6 : 1) : 0
        property real cloud: sky.weatherNow.cloud
        property real rain: sky.rain
        property real snow: sky.snow
        property real wind: sky.weatherNow.wind
        property real fog: sky.fog
        property real sidereal: sky.lstDeg * Math.PI / 180
        property real motes: sky.sun.elev < -4 && sky.rain === 0 && sky.snow === 0 ? 1 : 0
        Behavior on motes { NumberAnimation { duration: 120000 } }
        property variant skyTex: skySrc
        property variant fgTex: worldImg
        property variant moonTex: moonImg
        property variant figTex: figSrc
        property real world: worldImg.status === Image.Ready ? 1 : 0
        property real latRad: sky.lat * Math.PI / 180
        property real fgAspect: worldImg.implicitHeight > 0 ? worldImg.implicitWidth / worldImg.implicitHeight : 1.7
        fragmentShader: Qt.resolvedUrl("../shaders/sky.frag.qsb")
        // Said once, so a blank sky can be explained: journalctl --user -b | grep "Tlonix Sky"
        onStatusChanged: {
            if (status === ShaderEffect.Error) console.warn("Tlonix Sky: the shader did not load, showing the plain surface instead. " + log);
            else if (status === ShaderEffect.Compiled) console.info("Tlonix Sky: the shader is running");
        }
    }

    Visitors {
        anchors.fill: parent
        sunElev: sky.sun.elev
        calm: sky.rain === 0 && sky.snow === 0 && sky.fog === 0
        animate: sky.animate
        force: sky.forceVisitor
    }

    // ── the emblem: the Tlonix rotorelief, wandering, turning slowly ──
    Item {
        id: emblem
        readonly property real size: Math.min(sky.width, sky.height) * 0.11
        width: size; height: size
        // It wanders the sky on incommensurate slow sines, so its path never
        // repeats and is never predictable, and it comes and goes like a thought.
        readonly property real c: sky.life + sky.dayIndex * 1000
        x: sky.width * (0.5 + 0.30 * Math.sin(c * 0.0021 + 1.0) * Math.cos(c * 0.00067)) - size / 2
        y: sky.height * (0.30 + 0.13 * Math.sin(c * 0.0013 + 2.0) + 0.04 * Math.sin(c * 0.0047)) - size / 2
        opacity: Math.max(0.05, 0.42 + 0.34 * Math.sin(c * 0.0029) * Math.sin(c * 0.00091 + 1.3))
        Image {
            anchors.fill: parent
            source: "../art/emblem.svg"
            sourceSize: Qt.size(emblem.size * 2, emblem.size * 2)
            smooth: true; mipmap: true
            transform: Rotation {
                origin.x: emblem.size / 2; origin.y: emblem.size / 2
                angle: -sky.life * 4         // one turn in ninety seconds: the rotorelief reads as depth
            }
        }
    }

    // `life`: seconds, advanced smoothly by the animation system (not the 5 fps
    // weather clock), for the emblem. The sky shader is cached in a layer, so this
    // only re-composes, it doesn't re-render the sky.
    property real life: 0
    NumberAnimation on life { from: 0; to: 1e6; duration: 1e9; loops: Animation.Infinite; running: sky.animate && sky.visible }

    // ── on clear nights, one molecule among the stars (never labelled) ──
    readonly property var molNames: Object.keys(Mol.MOLECULES)
    readonly property int dayIndex: Math.floor((now.getTime() - now.getTimezoneOffset() * 60000 - 12 * 3600000) / 864e5)
    readonly property var molecule: Mol.MOLECULES[molNames[((dayIndex % molNames.length) + molNames.length) % molNames.length]]
}
