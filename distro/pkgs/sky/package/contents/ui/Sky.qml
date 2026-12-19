// Tlonix Sky: everything but the Plasma wrapper, so a test harness can render it.
//
// The sky over `lat`/`lon`, and under it a World: a place drawn by a shader,
// lit by this sky and wet by this weather. Which World is today's is decided
// by the day alone (today.js), the same on every Tlonix desktop and on the
// website. With `weather` on, the weather is live from Open-Meteo: no key, the
// only network call this wallpaper makes, and the only thing it sends is the
// place rounded to 0.1 degree (a cell about eleven kilometres wide).
//
// The drawing is three passes, each kept as a picture and drawn again only
// when something it shows has changed:
//   skyFx   -> skyOut    the sky (shaders/sky.frag.qsb), with the named stars and the molecules over it
//   bakeFx  -> bakeOut   what a World works out once a day (the Neuron forest grows its trees)
//   worldFx -> worldOut  the World, which sees the sky behind it (water mirrors it)
//   veilFx  -> veilOut   rain and snow, falling in front of everything
// All of them take their light from one description of the sky (SkyState.js),
// so the World's shadows fall away from the Sun that is drawn.
import QtQuick
import QtQuick.Window
import QtQuick.Shapes
import "astro.js" as Astro
import "stars.js" as Stars
import "SkyState.js" as SkyState
import "today.js" as Today
import "registry.js" as Registry

Item {
    id: sky

    // The place, in degrees north and east. Whoever shows a Sky sets it
    // (main.qml: from the time zone or the settings, and no Sky at all when
    // neither gives one).
    property real lat: 0
    property real lon: 0
    // false: never ask the network for anything.
    property bool weather: true
    // false: hold still (reduced motion). One frame is drawn when the sky changes.
    property bool animate: true
    // Previews: a fixed moment / weather instead of now / live.
    property var at: null
    property string forceWeather: ""
    property string forceVisitor: ""
    // Which World: "today" (the day's, by lot), a World's id, or "none" (the sky alone).
    property string world: "today"
    // How finely the World is drawn: 0, 1 or 2; -1 measures this computer and chooses.
    property int quality: -1

    // What is drawn while the weather is not known (switched off, offline, or
    // not answered yet): a calm sky with a few clouds, so the sun, the moon and
    // the stars stay visible. Nothing is invented beyond that.
    readonly property var calm: ({ code: 1, cloud: 0.3, temp: NaN, wind: 0.1, label: "" })
    property var wx: calm
    readonly property var weatherNow: forceWeather ? presetWeather(forceWeather) : (weather ? wx : calm)
    property var now: at ? at : new Date()

    // ── the World, and how the frame is composed for it ─────────────────
    readonly property var worlds: Registry.REGISTRY.worlds
    function byId(id) { for (let i = 0; i < worlds.length; i++) if (worlds[i].id === id) return worlds[i]; return null; }
    readonly property int utcDay: Math.floor(now.getTime() / 86400000)
    readonly property var entry: world === "none" ? null : (byId(world) || Today.worldOfDay(new Date(utcDay * 86400000), worlds))
    // The sky alone keeps a low horizon; the sky shader mirrors itself under it, as still water would.
    readonly property var alone: ({ horizon: 0.12, fov: 0.42, safe: [[0.07, 0.1], [0.62, 0.1]] })
    readonly property var comp: entry ? (height > width ? entry.composition.portrait : entry.composition.landscape) : alone
    readonly property real aspect: width / Math.max(1, height)

    // ── sun & moon (astro.js: checked against an ephemeris by the build) ──
    // Hour angle -> x across the screen (east left, west right); elevation -> y,
    // from the World's horizon up. This is a drawing, not a projection: the Sun
    // and the Moon are at their real height and on their real side of the sky,
    // on a scale that keeps them on the screen.
    function skyPos(ha, elev) {
        const top = 1 - comp.horizon;                       // the horizon, measured from the top
        return Qt.point(0.5 + Math.max(-1, Math.min(1, ha / 110)) * 0.38,
                        top - Math.max(-0.1, Math.min(1, elev / 35)) * (top - 0.08));
    }
    readonly property var sun: Astro.sun(now, lat, lon)
    readonly property var moon: Astro.moon(now, lat, lon)
    readonly property bool isDay: sun.elev > 3
    readonly property real lstDeg: Astro.lst(Astro.julian(now), lon)
    readonly property point sunPos: skyPos(sun.ha, sun.elev)
    readonly property point moonPos: skyPos(moon.ha, moon.elev)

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

    // ── one description of the sky, and every light that follows from it ──
    // SkyState.js is the website's own light model (generated from it by the
    // build), so the World on the desktop is lit as it is on the site.
    readonly property var skyState: ({
        sunAlt: sun.elev, sunX: sunPos.x, sunY: 1 - sunPos.y,
        moonAlt: moon.elev, moonX: moonPos.x, moonY: 1 - moonPos.y,
        moonPhase: moon.phase, moonFrac: (1 - Math.cos(moon.phase * 2 * Math.PI)) / 2,
        cloud: weatherNow.cloud, rain: rain, snow: snow, fog: fog, wind: weatherNow.wind,
        wet: null, snowCover: null,
        seed: SkyState.daySeed(new Date(utcDay * 86400000)), lat: lat, lst: lstDeg
    })
    readonly property var u: SkyState.uniformsFrom(skyState, { aspect: aspect, fov: comp.fov, horizon: comp.horizon })
    onUChanged: applyAll()
    Component.onCompleted: { applyAll(); spot = wantedSpot; newWorld(); }
    function applyAll() {
        skyFx.apply(u);
        for (const pass of [bakeFx, worldFx, veilFx, probeFx]) if (pass.item) pass.item.apply(u);
        redraw();
    }
    function srgb(v) { return Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2); }

    // ── clocks ───────────────────────────────────────────────────────────
    // Battery first. Nothing is drawn unless something has changed, and time
    // moves no faster than it is needed: thirty times a second while rain or
    // snow falls, twenty in a strong wind, and in calm weather only as often
    // as the World's own slow motion asks (each World says how few frames a
    // second that is: calmFps; four at least while a molecule is turning). Not at all when motion is switched off, or
    // when this computer cannot draw the World at any pace (`still`): then one
    // frame is drawn each time the sky itself has moved on.
    readonly property bool falling: rain > 0 || snow > 0
    readonly property real calmFps: entry ? entry.calmFps : 4
    readonly property real fps: probing || falling ? 30 : weatherNow.wind >= 0.5 ? Math.max(20, calmFps) : Math.max(calmFps, molecules.count ? 4 : 0)
    readonly property bool moving: animate && visible && !still
    // Seconds since midnight UTC, from the real clock, so motion keeps its
    // true pace however unevenly frames arrive. Previews fix it.
    property real wall: Date.now() / 1000
    property real clock: wall % 86400
    Timer {
        interval: Math.round(1000 / sky.fps)
        running: sky.moving
        repeat: true
        onTriggered: sky.wall = Date.now() / 1000
    }
    // The sky itself turns slowly: three looks a minute follow the Sun closely
    // enough, and one every two minutes where each look is costly.
    Timer { interval: (sky.still ? 120 : 20) * 1000; running: !sky.at; repeat: true; onTriggered: sky.now = new Date() }
    // A World's clock starts again every hour (its motion is made to close on
    // itself there), which keeps its arithmetic exact. The sky's clouds drift
    // on the whole day's clock.
    readonly property real worldTime: clock % 3600
    readonly property real skyTime: clock

    // ── how finely: a tier per World and computer, measured ──────────────
    // Tier 2 draws every pixel, tier 1 three quarters of them each way, tier 0
    // half. A World names the tier to begin at. Then this computer is measured:
    // for a second the World is drawn three times over, thirty times a second,
    // and each frame is timed from the moment drawing begins to the moment it
    // is on the screen. If that takes longer than a thirtieth of a second, the
    // World alone costs more than a third of one: the tier steps down and the
    // measurement is taken again. If the lowest tier is too slow as well, the
    // World is held still. While rain or snow falls every frame is timed, and
    // the tier steps down if they come late. A computer on which single frames
    // take a third of a second (one drawing without a graphics card) is told
    // apart at once, before any measurement.
    property int autoTier: 1
    property bool still: false
    // Rain and snow are drawn thirty times a second and hide fine detail: never at the full size then.
    readonly property int tier: quality >= 0 ? Math.min(2, quality) : falling ? Math.min(1, autoTier) : autoTier
    readonly property real dpr: Math.min(1.5, Screen.devicePixelRatio)
    readonly property real scaleOfTier: [0.5, 0.75, 1][tier] * dpr
    property bool probing: false
    property var timed: []
    property real frameBegan: 0
    property int slowFrames: 0
    property int seenFrames: 0
    function startProbe() {
        if (!entry || !animate || quality >= 0 || at) return;
        timed = []; seenFrames = 0; probing = true; probeLimit.restart();
    }
    function median(a) { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; }
    function stepDown(veryLate) {
        timed = [];
        if (veryLate || autoTier === 0) {
            autoTier = 0; still = true; probing = false;
            console.info("Tlonix Sky: this computer draws the World too slowly to move it; it is held still");
        } else {
            autoTier -= 1;
            console.info("Tlonix Sky: the World is drawn at tier " + autoTier);
            startProbe();
        }
    }
    Connections {
        target: sky.Window.window
        enabled: sky.moving && sky.quality < 0 && !sky.at && sky.entry !== null
        function onBeforeRendering() { if (!sky.frameBegan) sky.frameBegan = Date.now(); }
        function onFrameSwapped() {
            const took = sky.frameBegan ? Date.now() - sky.frameBegan : 0;
            sky.frameBegan = 0;
            sky.seenFrames += 1;
            if (sky.seenFrames <= 3) return;            // the first frames carry a shader's compilation
            sky.slowFrames = took > 330 ? sky.slowFrames + 1 : 0;
            if (sky.slowFrames >= 2) { sky.stepDown(true); return; }
            if (!sky.probing && !sky.falling) return;
            sky.timed.push(took);
            // Six frames are enough to know a hopeless case: no need to labour through the rest.
            if (sky.probing && sky.timed.length === 6 && sky.median(sky.timed) > 100) sky.stepDown(sky.median(sky.timed) > 250);
            else if (sky.probing && sky.timed.length >= 24) {
                if (sky.median(sky.timed) > 36) sky.stepDown(false); else { sky.probing = false; sky.timed = []; }
            } else if (!sky.probing && sky.timed.length >= 90) {
                if (sky.median(sky.timed) > 50) sky.stepDown(false); else sky.timed = [];
            }
        }
    }
    // No frames came (the desktop is covered, or the screen is off): stop asking.
    Timer { id: probeLimit; interval: 15000; onTriggered: sky.probing = false }
    function newWorld() { autoTier = entry ? entry.tier : 1; still = false; seenFrames = 0; slowFrames = 0; firstLook.restart(); }
    onEntryChanged: newWorld()
    // Held still is not for ever: every quarter of an hour the lowest tier is measured again.
    Timer { interval: 15 * 60 * 1000; running: sky.still && sky.animate && sky.quality < 0; repeat: true; onTriggered: { sky.slowFrames = 0; sky.still = false; sky.startProbe(); } }
    onFallingChanged: timed = []
    // A moment after a World appears (its shader compiled, its first frame drawn), measure.
    Timer { id: firstLook; interval: 3000; onTriggered: sky.startProbe() }

    // ── underneath: if no shader can run, the hour's colour remains ──────
    Rectangle {
        anchors.fill: parent
        color: Qt.rgba(sky.srgb(0.5 * (sky.u.uSkyZenith[0] + sky.u.uSkyHorizon[0])), sky.srgb(0.5 * (sky.u.uSkyZenith[1] + sky.u.uSkyHorizon[1])),
                       sky.srgb(0.5 * (sky.u.uSkyZenith[2] + sky.u.uSkyHorizon[2])), 1)
    }
    // Any texture, for a pass that declares a picture it does not use.
    Rectangle { id: nothing; width: 2; height: 2; color: "transparent"; visible: false }
    ShaderEffectSource { id: none; sourceItem: nothing; width: 2; height: 2; visible: false }

    // The measurement's extra load: the World once more at twice its pixels,
    // kept under everything, and there only while measuring.
    Loader {
        id: probeFx
        active: sky.probing && sky.entry !== null
        onLoaded: { item.apply(sky.u); sky.redraw(); }
        sourceComponent: WorldEffect {
            visible: false
            width: sky.width; height: sky.height
            fragmentShader: Qt.resolvedUrl("../worlds/" + sky.entry.id + ".frag.qsb")
            uResolution: Qt.vector2d(probeOut.textureSize.width, probeOut.textureSize.height)
            uTime: sky.worldTime + 1800; uTier: sky.tier; uSkyTex: 1
            uSky: skyOut; uBake: bakeFx.item ? bakeOut : none
        }
    }
    ShaderEffectSource {
        id: probeOut
        width: 1; height: 1
        visible: probeFx.item !== null
        sourceItem: probeFx.item ? probeFx.item : nothing
        textureSize: Qt.size(Math.max(2, Math.round(sky.width * sky.scaleOfTier * 1.4142)), Math.max(2, Math.round(sky.height * sky.scaleOfTier * 1.4142)))
        live: false
    }

    // ── the sky ─────────────────────────────────────────────────────────
    // The named stars are where they are tonight: from right ascension and
    // declination through the same turn of the sky and the same lens as the
    // shader's Milky Way, so a constellation stands rightly against it.
    function toFrame(raDeg, decDeg) {
        const m = u.uCelestial, r = raDeg * Math.PI / 180, d = decDeg * Math.PI / 180;
        const a = Math.cos(d) * Math.cos(r), b = Math.cos(d) * Math.sin(r), c = Math.sin(d);
        const x = m[0] * a + m[4] * b + m[8] * c, y = m[1] * a + m[5] * b + m[9] * c, z = m[2] * a + m[6] * b + m[10] * c;
        if (z < 0.05 || y < 0.01) return null;                         // behind the eye, or under the horizon
        const fx = 0.5 + x / z / (2 * aspect * comp.fov), fy = comp.horizon + y / z / (2 * comp.fov);
        if (fx < -0.1 || fx > 1.1 || fy > 1.1) return null;
        return Qt.point(fx * width, (1 - fy) * height);
    }
    readonly property var starPts: {
        const out = {};
        for (const k in Stars.STARS) {
            const s = Stars.STARS[k], q = toFrame(s[0], s[1]);
            if (q) out[k] = [q.x, q.y, s[2]];
        }
        return out;
    }
    readonly property var starList: Object.keys(starPts).map(k => starPts[k])
    readonly property var lineList: Stars.LINES.filter(l => starPts[l[0]] && starPts[l[1]]).map(l => [starPts[l[0]], starPts[l[1]]])
    // Stars are out when the Sun is well down and the air is clear.
    readonly property real starry: u.uNight * Math.max(0, 1 - weatherNow.cloud * 1.5) * (1 - 0.9 * fog)
    // What a molecule's path keeps clear of: the named stars and their lines, the Moon, the emblem.
    // The molecules in view now, by name (previews say so).
    readonly property var moleculesInView: molecules.lanes.filter(v => v !== null).map(v => v.name)
    readonly property var keepClear: {
        const out = starList.map(s => [s[0], s[1], 18]);
        for (const l of lineList) {
            const n = Math.ceil(Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) / 16);
            for (let i = 1; i < n; i++) out.push([l[0][0] + (l[1][0] - l[0][0]) * i / n, l[0][1] + (l[1][1] - l[0][1]) * i / n, 8]);
        }
        if (moon.elev > -2) out.push([moonPos.x * width, moonPos.y * height, shortSide * 0.035 + 30]);
        if (spot >= 0) out.push([emblem.home[0] * width + emblem.size / 2, emblem.home[1] * height + emblem.size / 2, emblem.size]);
        return out;
    }

    Item {
        id: skyStage
        anchors.fill: parent
        WorldEffect {
            id: skyFx
            anchors.fill: parent
            fragmentShader: Qt.resolvedUrl("../shaders/sky.frag.qsb")
            uTime: sky.skyTime; uTier: 2; uSkyTex: 0
            uSky: none; uBake: none
            blending: false
            // Said once, so a blank sky can be explained: journalctl --user -b | grep "Tlonix Sky"
            onStatusChanged: {
                if (status === ShaderEffect.Error) console.warn("Tlonix Sky: the shader did not load, showing the plain surface instead. " + log);
                else if (status === ShaderEffect.Compiled) console.info("Tlonix Sky: the shader is running");
            }
        }
        Item {
            id: named
            anchors.fill: parent
            visible: opacity > 0.01
            opacity: sky.starry
            Repeater {
                model: sky.lineList
                delegate: Shape {
                    required property var modelData
                    anchors.fill: parent
                    ShapePath {
                        strokeColor: Qt.rgba(0.85, 0.88, 1.0, 0.085); strokeWidth: 1; fillColor: "transparent"
                        startX: modelData[0][0]; startY: modelData[0][1]
                        PathLine { x: modelData[1][0]; y: modelData[1][1] }
                    }
                }
            }
            Repeater {
                model: sky.starList
                delegate: Rectangle {
                    required property var modelData
                    // as the eye sees a dark sky, and as the website draws them: magnitude 1 plainly bright, 3 easily seen
                    readonly property real r: Math.max(0.7, 2.1 - 0.36 * modelData[2])
                    width: r * 2; height: r * 2; radius: r
                    x: modelData[0] - r; y: modelData[1] - r
                    color: modelData[2] < 0.6 ? "#fff4e6" : "#f2f5ff"
                    opacity: Math.max(0.15, Math.min(1, 1 - (modelData[2] - 1) * 0.155))
                }
            }
            // And among the stars, now and then, a molecule (Molecules.qml).
            Molecules {
                id: molecules
                anchors.fill: parent
                visible: sky.starry > 0.02
                time: sky.at ? sky.at.getTime() / 1000 : sky.wall
                still: !sky.moving
                fixed: sky.at !== null
                seed: Math.floor(sky.now.getTime() / 3600000)
                zone: Qt.rect(width * 0.05, height * 0.07, width * 0.9, height * ((1 - sky.comp.horizon) * 0.82 - 0.07))
                avoid: sky.keepClear
            }
        }
    }
    ShaderEffectSource { id: skyOut; anchors.fill: parent; sourceItem: skyStage; hideSource: true; live: true }

    // ── the World ───────────────────────────────────────────────────────
    // Each pass is there only while it has something to draw.
    Loader {
        id: bakeFx
        active: sky.entry !== null && !!sky.entry.bake
        onLoaded: { item.apply(sky.u); bakeOut.scheduleUpdate(); sky.redraw(); }
        sourceComponent: WorldEffect {
            visible: false
            width: sky.entry.bake.size[0]; height: sky.entry.bake.size[1]
            fragmentShader: Qt.resolvedUrl("../worlds/" + sky.entry.id + ".bake.frag.qsb")
            uTime: 0; uTier: 2; uSkyTex: 0
            uSky: none; uBake: none
            blending: false
            onUSeedChanged: bakeOut.scheduleUpdate()
            onFragmentShaderChanged: bakeOut.scheduleUpdate()
        }
    }
    ShaderEffectSource {
        id: bakeOut
        visible: false
        width: bakeFx.item ? bakeFx.item.width : 2; height: bakeFx.item ? bakeFx.item.height : 2
        sourceItem: bakeFx.item ? bakeFx.item : nothing
        textureSize: Qt.size(width, height)
        live: false                    // once a day: when the seed changes
        onScheduledUpdateCompleted: sky.redraw()
        mipmap: true
        format: ShaderEffectSource.RGBA16F
        wrapMode: sky.entry && sky.entry.bake && sky.entry.bake.wrap === "repeat" ? ShaderEffectSource.Repeat : ShaderEffectSource.ClampToEdge
    }
    // The World and the veil are each kept as a picture and drawn again only
    // when asked (redraw, below): once for every step of the clock and every
    // change of the sky. Left to themselves they would be drawn twice a step,
    // the second time because the picture of the sky behind them is new.
    Loader {
        id: worldFx
        anchors.fill: parent
        active: sky.entry !== null
        onLoaded: { item.apply(sky.u); sky.redraw(); }
        sourceComponent: WorldEffect {
            fragmentShader: Qt.resolvedUrl("../worlds/" + sky.entry.id + ".frag.qsb")
            uResolution: Qt.vector2d(worldOut.textureSize.width, worldOut.textureSize.height)
            uTime: sky.worldTime; uTier: sky.tier; uSkyTex: 1
            uSky: skyOut; uBake: bakeFx.item ? bakeOut : none
            onStatusChanged: {
                if (status === ShaderEffect.Error) console.warn("Tlonix Sky: the World " + sky.entry.id + " did not load, showing the sky alone. " + log);
                sky.redraw();
            }
        }
    }
    ShaderEffectSource {
        id: worldOut
        anchors.fill: parent
        visible: worldFx.item !== null && worldFx.item.status !== ShaderEffect.Error
        sourceItem: worldFx.item ? worldFx.item : nothing
        hideSource: worldFx.item !== null
        live: false
        smooth: true
        // At the tier's size: fewer pixels drawn, stretched over the same screen.
        textureSize: Qt.size(Math.max(2, Math.round(width * sky.scaleOfTier)), Math.max(2, Math.round(height * sky.scaleOfTier)))
        onTextureSizeChanged: sky.redraw()
    }
    Loader {
        id: veilFx
        anchors.fill: parent
        active: sky.falling
        onLoaded: { item.apply(sky.u); sky.redraw(); }
        sourceComponent: WorldEffect {
            fragmentShader: Qt.resolvedUrl("../worlds/_veil.frag.qsb")
            uResolution: Qt.vector2d(veilOut.textureSize.width, veilOut.textureSize.height)
            uTime: sky.worldTime; uTier: sky.tier; uSkyTex: 1
            uSky: skyOut; uBake: none
            onStatusChanged: sky.redraw()
        }
    }
    ShaderEffectSource {
        id: veilOut
        anchors.fill: parent
        visible: veilFx.item !== null
        sourceItem: veilFx.item ? veilFx.item : nothing
        hideSource: veilFx.item !== null
        live: false
        smooth: true
        textureSize: Qt.size(Math.max(2, Math.round(width * sky.dpr)), Math.max(2, Math.round(height * sky.dpr)))
        onTextureSizeChanged: sky.redraw()
    }
    function redraw() {
        worldOut.scheduleUpdate();
        if (veilFx.item) veilOut.scheduleUpdate();
        if (probeFx.item) probeOut.scheduleUpdate();
    }
    onWorldTimeChanged: redraw()

    Visitors {
        anchors.fill: parent
        sunElev: sky.sun.elev
        calm: sky.rain === 0 && sky.snow === 0 && sky.fog === 0
        animate: sky.moving
        force: sky.forceVisitor
    }

    // ── the emblem: the Tlonix rotorelief, small, faint, turning slowly ──
    // It keeps to the places a World leaves free for words (its manifest's
    // `safe` spots, best first), takes the first that neither the Moon nor the
    // Sun stands in, and comes and goes like a thought. It never crosses the
    // Moon, and never the thing a World is about.
    readonly property real shortSide: Math.min(width, height)
    function free(i) {
        const s = comp.safe[i], cx = s[0] * width + emblem.size * 0.5, cy = s[1] * height + emblem.size * 0.5, keep = 0.13 * shortSide;
        const far = (p, up) => !up || Math.hypot(p.x * width - cx, p.y * height - cy) > keep;
        return far(moonPos, moon.elev > -2) && far(sunPos, sun.elev > -2);
    }
    readonly property int wantedSpot: { for (let i = 0; i < comp.safe.length; i++) if (free(i)) return i; return -1; }
    property int spot: 0
    // (Not while the desktop is still finding its size: then it simply is where it belongs.)
    property bool ready: false
    Timer { interval: 2000; running: true; onTriggered: sky.ready = true }
    onWantedSpotChanged: if (ready) changeSpot.restart(); else spot = wantedSpot
    // Out, across, in: it is never seen travelling.
    SequentialAnimation {
        id: changeSpot
        NumberAnimation { target: emblem; property: "shown"; to: 0; duration: sky.moving ? 4000 : 0 }
        ScriptAction { script: sky.spot = sky.wantedSpot }
        NumberAnimation { target: emblem; property: "shown"; to: 1; duration: sky.moving ? 6000 : 0 }
    }
    Item {
        id: emblem
        readonly property real size: sky.shortSide * 0.065
        property real shown: 1
        readonly property var home: sky.comp.safe[Math.max(0, Math.min(sky.comp.safe.length - 1, sky.spot))]
        readonly property real c: sky.life + sky.dayIndex * 1000
        width: size; height: size
        visible: sky.spot >= 0 && opacity > 0.004
        x: home[0] * sky.width + 0.012 * sky.shortSide * Math.sin(c * 0.0021 + 1.0)
        y: home[1] * sky.height + 0.010 * sky.shortSide * Math.sin(c * 0.0013 + 2.0)
        opacity: shown * (0.14 + 0.11 * Math.sin(c * 0.0029) * Math.sin(c * 0.00091 + 1.3))
        Image {
            anchors.fill: parent
            source: "../art/emblem.svg"
            sourceSize: Qt.size(emblem.size * 2, emblem.size * 2)
            smooth: true; mipmap: true
            rotation: -sky.life * 1.5        // one turn in four minutes: slow enough to step with the World's own frames
        }
    }
    // `life`: the emblem's seconds. They advance with the clock above, in the
    // same step, so the emblem never asks for a frame of its own.
    readonly property real life: wall - born
    property real born: Date.now() / 1000

    readonly property int dayIndex: Math.floor((now.getTime() - now.getTimezoneOffset() * 60000 - 12 * 3600000) / 864e5)
}
