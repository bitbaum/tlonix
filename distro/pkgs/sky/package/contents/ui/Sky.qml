// Tlonix Sky: everything but the Plasma wrapper, so a test harness can render it.
//
// The sky over `lat`/`lon`, and under it a World: a place drawn by a shader,
// lit by this sky and wet by this weather. Which World is today's is decided
// by the day alone (today.js), the same on every Tlonix desktop and on the
// website. With `weather` on, the weather is live from Open-Meteo: no key, the
// only network call this wallpaper makes, and the only thing it sends is the
// place rounded to 0.1 degree (a cell about eleven kilometres wide).
//
// How much of it moves is the look: Full (everything alive), Calm (the World
// is a picture, drawn again when the sky has changed; the sky over it stays
// alive, slowly), Still (one picture, made again every few minutes). Asked for
// by name, or chosen by what this computer has shown it can draw ("auto").
//
// Another World is one step away: the emblem answers the pointer, and a click
// on it, a key, or a word to Virgil goes there, through the emblem's own
// circles.
//
// The drawing is three passes, each kept as a picture and drawn again only
// when something it shows has changed:
//   skyFx   -> skyOut    the sky (shaders/sky.frag.qsb), with the named stars and the molecules over it
//   bakeFx  -> bakeOut   what a World works out once a day (the Neuron forest grows its trees)
//   worldFx -> worldOut  the World, which sees the sky behind it (water mirrors it)
//   veilFx  -> veilOut   rain and snow, falling in front of everything
//   ghost, portal        on the way to another World only: the World that was, and the rings (shaders/portal.frag.qsb)
// All of them take their light from one description of the sky (SkyState.js),
// so the World's shadows fall away from the Sun that is drawn.
import QtQuick
import QtQuick.Window
import QtQuick.Shapes
import "astro.js" as Astro
import "SkyState.js" as SkyState
import "today.js" as Today
import "registry.js" as Registry
import "desks.js" as Desks
import "words.js" as Words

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
    // ("auto" and "drawn" say the same as "today" and "none": Virgil's words for them.)
    property string world: "today"
    // How much moves: "full", "calm", "still", or "auto" (chosen by what this computer has shown).
    property string look: "auto"
    // false: the emblem is not drawn (and is no door; the other ways to another World remain).
    property bool emblemOn: true
    // The pointer rests on the emblem. Whoever can see the pointer says so
    // (main.qml: the wallpaper itself lies under the desktop's icons and cannot).
    property bool hovered: false
    // How much larger than usual this person reads (1: letters of 10 points). Whoever can ask the desktop says so.
    property real letters: 1
    // A new World is travelled to. false: it simply stands there (previews).
    property bool travels: at === null
    // Previews: stop the journey at this point of it (0 .. 1) and stay there.
    property real ringHold: -1
    // Somebody asked for the next World here (a click on the emblem). The answer is to set `world`.
    signal wished(string what)
    // How finely the World is drawn: 0, 1, 2 or 3 (desks.js, LEVELS); -1 measures this computer and chooses.
    property int quality: -1
    // What was found out about this computer before (desks.js, learnt): begun with, and told again when it changes.
    property string learnt: ""
    signal learned(string what)
    property int newsTold: 0
    // Is there a graphics card? null: look for one (Card.qml); true or false: told (the checks).
    property var graphicsCard: null

    // What is drawn while the weather is not known (switched off, offline, or
    // not answered yet): a calm sky with a few clouds, so the sun, the moon and
    // the stars stay visible. Nothing is invented beyond that.
    readonly property var calm: ({ code: 1, cloud: 0.3, temp: NaN, wind: 0.1, label: "" })
    property var wx: calm
    readonly property var weatherNow: forceWeather ? presetWeather(forceWeather) : keptHour ? presetWeather(keptHour.weather) : (weather ? wx : calm)
    property var now: at ? at : new Date()
    // A World made of one day stands in that hour for good: the sun, the moon
    // and the stars of then and there, and the weather there was. (Which World
    // is today's, and everything else, still goes by the clock on the wall.)
    readonly property var keptHour: !at && entry && entry.day ? entry.day : null
    readonly property var skyNow: keptHour ? new Date(keptHour.at) : now
    readonly property real skyLat: keptHour && keptHour.lat !== null ? keptHour.lat : lat
    readonly property real skyLon: keptHour && keptHour.lon !== null ? keptHour.lon : lon

    // ── the World, and how the frame is composed for it ─────────────────
    readonly property var worlds: Registry.REGISTRY.worlds
    function byId(id) { for (const w of worlds.concat(made)) if (w.id === id) return w; return null; }
    // The Worlds made on this computer (config/main.xml, OwnWorlds). One that
    // is not whole is not there, and the World of the day stands instead.
    property string own: ""
    readonly property var made: {
        try {
            return JSON.parse(own || "[]").filter(w => /^my-[a-z0-9-]{1,40}$/.test(w.id) && /^\/[^?#%]+$/.test(w.folder) && w.composition && w.composition.landscape && w.composition.portrait)
                .map(w => Object.assign({}, w, { bake: null, tier: Math.max(0, Math.min(2, Number(w.tier) || 0)), calmFps: Math.max(0.2, Math.min(12, Number(w.calmFps) || 2)), day: hourOf(w.day) }));
        } catch (e) { return []; }
    }
    function hourOf(d) {
        const at = d ? Date.parse(d.at) : NaN, n = (v, most) => typeof v === "number" && Math.abs(v) <= most ? v : null;
        if (!(Math.abs(at) < 4.2e12)) return null;     // (1837 to 2103: as far as astro.js is good)
        const placed = n(d.lat, 90) !== null && n(d.lon, 180) !== null;
        return { at: at, weather: String(d.weather || "clear"), lat: placed ? d.lat : null, lon: placed ? d.lon : null };
    }
    function shaderOf(w) { return w.folder ? "file://" + encodeURI(w.folder) + "/world.frag.qsb" : Qt.resolvedUrl("../worlds/" + w.id + ".frag.qsb"); }
    readonly property int utcDay: Math.floor(now.getTime() / 86400000)
    readonly property var todays: Today.worldOfDay(new Date(utcDay * 86400000), worlds)
    // The World that is wanted, and the World that stands: between the two
    // lies the way there (below, "the way to another World").
    readonly property var wanted: world === "none" || world === "drawn" ? null : (byId(world) || todays)
    property var entry: null
    // The sky alone keeps a low horizon; the sky shader mirrors itself under it, as still water would.
    readonly property var alone: ({ horizon: 0.12, fov: 0.42, safe: [[0.07, 0.1], [0.62, 0.1]] })
    // Where the World that stands is composed, and where the eye is now: just
    // after stepping through, it still looks where it looked in the World
    // before, and settles (`settle` goes from 0 to 1).
    readonly property var compThere: entry ? (height > width ? entry.composition.portrait : entry.composition.landscape) : alone
    property var compFrom: null
    property real settle: 1
    readonly property var comp: {
        if (settle >= 1 || !compFrom) return compThere;
        const e = settle * settle * (3 - 2 * settle);
        return { horizon: compFrom.horizon + (compThere.horizon - compFrom.horizon) * e, fov: compFrom.fov + (compThere.fov - compFrom.fov) * e, safe: compThere.safe };
    }
    readonly property real aspect: width / Math.max(1, height)

    // ── sun & moon (astro.js: checked against an ephemeris by the build) ──
    // Hour angle -> x across the screen (east left, west right); elevation -> y,
    // from the World's horizon up. This is a drawing, not a projection: the Sun
    // and the Moon are at their real height and on their real side of the sky,
    // on a scale that keeps them on the screen.
    // At night the Moon has company: it stands among its true stars wherever the
    // window looks, and at the window's edge, at its height, while it is beyond it.
    function skyPos(ha, elev) {
        const top = 1 - comp.horizon;                       // the horizon, measured from the top
        return Qt.point(0.5 + Math.max(-1, Math.min(1, ha / 110)) * 0.38,
                        top - Math.max(-0.1, Math.min(1, elev / 35)) * (top - 0.08));
    }
    readonly property var sun: Astro.sun(skyNow, skyLat, skyLon)
    readonly property var moon: Astro.moon(skyNow, skyLat, skyLon)
    readonly property bool isDay: sun.elev > 3
    readonly property real lstDeg: Astro.lst(Astro.julian(skyNow), skyLon)
    readonly property point sunPos: skyPos(sun.ha, sun.elev)
    readonly property point moonPos: {
        if (skyLat < 0) return skyPos(moon.ha, moon.elev);     // the window looks south, and there the Moon goes through the north
        const d = Math.PI / 180, H = moon.ha * d, dec = moon.dec * d, la = skyLat * d;
        // west and south of straight up, then the angle from the south, held inside the frame
        const west = Math.cos(dec) * Math.sin(H), south = Math.sin(la) * Math.cos(dec) * Math.cos(H) - Math.cos(la) * Math.sin(dec);
        const edge = Math.atan(2 * aspect * comp.fov * 0.4), side = Math.max(-edge, Math.min(edge, Math.atan2(west, south)));
        const y = comp.horizon + Math.tan(Math.max(-10, Math.min(80, moon.elev)) * d) / Math.cos(side) / (2 * comp.fov);
        return Qt.point(0.5 + Math.tan(side) / (2 * aspect * comp.fov), 1 - Math.min(0.92, y));
    }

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
        // Qt would send the languages of this computer along.
        x.setRequestHeader("Accept-Language", "*");
        x.send();
    }
    Timer { interval: 15 * 60 * 1000; running: sky.weather && !sky.at && !sky.forceWeather && !sky.keptHour; repeat: true; triggeredOnStart: true; onTriggered: sky.fetchWeather() }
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
        seed: SkyState.daySeed(keptHour ? skyNow : new Date(utcDay * 86400000)), lat: skyLat, lst: lstDeg
    })
    readonly property var u: SkyState.uniformsFrom(skyState, { aspect: aspect, fov: comp.fov, horizon: comp.horizon })
    onUChanged: applyAll()
    Component.onCompleted: { if (!at) Desks.remember(learnt); desk = Desks.join(); entry = wanted; asked = world; begun = true; applyAll(); spot = wantedSpot; rehome(); newWorld(); sayLook(); }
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
    // second that is: calmFps). That is the look Full.
    //
    // Calm: the World is not moved at all. It is drawn once, and again when
    // the sky has changed (once a minute, and with the weather); only the sky
    // above it keeps its clock, twice a second, and rain and snow fall fifteen
    // times a second. Still: no clock; one picture, made again every five
    // minutes. Motion switched off (reduced motion) is a picture too, made
    // again three times a minute.
    readonly property bool falling: rain > 0 || snow > 0
    readonly property real calmFps: entry ? entry.calmFps : 4
    readonly property real wantedFps: falling ? 30 : weatherNow.wind >= 0.5 ? Math.max(20, calmFps) : calmFps
    // The drops fall thirty times a second in front of a World that needs far less: eight, for the rings in its puddles.
    readonly property real worldFps: falling ? Math.max(8, calmFps) : wantedFps
    readonly property real skyFps: falling ? 15 : weatherNow.wind >= 0.5 ? 8 : 2
    // Fast weather: drawn so often that every desktop's share of the graphics card counts.
    readonly property bool fast: wantedFps >= 15
    // While measuring, and while the eye settles in a new World: thirty. Otherwise what the weather
    // asks for, and no more than this computer has shown it can draw (below).
    readonly property real fps: probing ? 30 : settling ? Math.min(30, pace) : worldLive ? Math.min(wantedFps, pace) : skyFps
    readonly property bool moving: animate && visible && lookNow !== "still"
    // Seconds since midnight UTC, from the real clock, so motion keeps its
    // true pace however unevenly frames arrive. Previews fix it.
    property real wall: Date.now() / 1000
    property real clock: wall % 86400
    Timer {
        interval: Math.round(1000 / sky.fps)
        running: sky.moving && !sky.empty
        repeat: true
        onTriggered: sky.wall = Date.now() / 1000
    }
    // The sky itself turns slowly: three looks a minute follow the Sun closely
    // enough; one a minute where each is a new picture of the World (Calm),
    // one every five where nothing else is ever drawn (Still).
    Timer { interval: (sky.lookNow === "still" ? 300 : sky.resting ? 120 : sky.lookNow === "calm" ? 60 : 20) * 1000; running: !sky.at; repeat: true; onTriggered: sky.now = new Date() }
    // A World's clock starts again every hour (its motion is made to close on
    // itself there), which keeps its arithmetic exact. The sky's clouds drift
    // on the whole day's clock.
    readonly property real worldTime: clock % 3600
    // Clouds and the glimmer of the stars are slow: two pictures of the sky a second are enough, however often the
    // World under it or the rain in front is drawn. (It is a third of what a World costs, and more on a weak computer.)
    readonly property real skyTime: Math.floor(clock * 2) / 2

    // ── how finely and how often: measured, on this computer ─────────────
    // There are four tiers, from half the pixels to more than all (desks.js,
    // LEVELS). A World names the tier to begin at. What this computer can do is
    // then counted: how many times a second the World was really drawn, set
    // against how many times it was asked for. (Counted, not timed: on a
    // screen a frame is finished at the next refresh, so the time of one frame
    // says sixteen milliseconds or thirty-three and little in between, and
    // every desktop of the shell waits for the others.)
    //
    // When. Not while the shell is starting: nothing is judged in the first 25
    // seconds, and then only once frames come evenly (after half a minute more
    // it is measured anyway, and the journal says the frames were uneven). One
    // desktop measures at a time (desks.js), each screen a few seconds after
    // the one before it, because they share one graphics card.
    //
    // The tier. For two seconds the World is asked for thirty times a second
    // and drawn twice over (the second time out of sight). How often it has to
    // come then depends on how often it is drawn afterwards (needed, below): a
    // World that moves four times a second in calm weather is not made coarse
    // because it could not be drawn thirty times. If it comes too slowly it is
    // counted a second time (something else may have been in the way), and if
    // it is too slow again the tier steps down and is measured there. (Back up
    // it takes a little more: a tier is not to flicker between two answers.)
    // Between the two counts the World stands still for a second and a half
    // and only empty frames are asked for. If even those do not come, the
    // computer is busy with something else (a program being built, an update)
    // and the count says nothing about the World: it is measured again later.
    // The lowest tier has nowhere to step to: it is measured as it is. All
    // the desktops of one shell show a World at the same tier (desks.js); the
    // one with the most pixels asks for a finer one, for all.
    //
    // The pace. All the time, the World is counted against what was asked. If
    // twice in a row it came less than four fifths as often, something gives:
    // in fast weather (rain, snow, a strong wind) first the tier, then the
    // pace, 30 frames a second, then 20, 15, 10, 6, 4. Rain that falls
    // fifteen times a second is still rain. The desktops of one shell take
    // these two steps together (desks.js): it is one graphics card and one
    // weather.
    //
    // The look, when it is left to this ("auto"), follows from the same
    // counting. Full, as long as the World comes. No graphics card: Still, from
    // the start and without measuring (Card.qml): a computer that draws with
    // its processor could often move the World, and would do little else.
    // (Unless a size was chosen by hand: then it is taken at its word.)
    //
    // Calm, the last resort of a computer that has a graphics card: only when
    // the World cannot be drawn four times a second at the lowest tier, or
    // every drawing there takes more than a tenth of a second. Even then it
    // first rests for a minute (as a picture, under a sky that goes on) and is
    // measured again, and only if that fails too is the look Calm: one bad
    // moment is not a verdict. A World in Calm by this verdict is measured
    // again after five minutes, then every fifteen, and when the weather
    // changes. In the same rhythm a World that stepped down asks for more
    // again: a faster pace by trying it, a finer tier by measuring it out of
    // sight.
    //
    // A look asked for by name is kept whatever is counted. Full is still
    // measured, for its tier and its pace; if the World comes too slowly even
    // so, the journal says it once and the World goes on as asked.
    //
    // Every outcome is written to the journal with the numbers it rests on.
    property int autoTier: 1            // what this desktop's own measurement allows
    property int fastTier: 2            // desks.js, mirrored: what fast weather allows, on every desktop
    property int pace: 30               // desks.js, mirrored: frames a second at most
    property bool resting: false        // the World came too slowly and is not moved: for a minute, or (held) by verdict
    // No graphics card at all: nothing is moved and nothing is measured, unless a look or a size was chosen by hand.
    Loader { id: card; source: sky.graphicsCard === null ? "Card.qml" : "" }
    readonly property bool software: graphicsCard === false || (graphicsCard === null && card.status === Loader.Ready && card.item.known && !card.item.found)
    readonly property bool choosing: look !== "full" && look !== "calm" && look !== "still"
    readonly property bool cardless: software && choosing && quality < 0 && animate && !at
    onCardlessChanged: if (cardless) console.info("Tlonix Sky: this computer has no graphics card (none is listed in /sys/class/drm), so the look is Still: one picture, made again every five minutes. To have it move all the same, choose the look Calm or Full in the wallpaper's settings")
    property bool held: false           // the verdict: two measurements a minute apart both failed
    property bool insisted: false       // Full was asked for by name and the World came too slowly: said once, not judged again
    // The look there is now.
    readonly property string lookNow: !choosing ? look : cardless ? "still" : resting ? "calm" : "full"
    readonly property bool worldLive: lookNow === "full"
    readonly property string lookWhy: !choosing ? Words.mark("as asked") : cardless ? Words.mark("no graphics card") : held ? Words.mark("the World came too slowly, twice") : resting ? Words.mark("the World came too slowly; measured again in a minute") : Words.mark("the World comes as often as it is asked for")
    // Still being looked for (the list of graphics cards comes a moment after the wallpaper): nothing is said of the look until then.
    readonly property bool cardSought: graphicsCard === null && card.status === Loader.Loading || (card.status === Loader.Ready && !card.item.known)
    // (Later: once every binding has followed. The look and its reason change together, and the line must carry both.)
    onCardSoughtChanged: Qt.callLater(sayLook)
    function sayLook() {
        if (!begun || at || (choosing && cardSought)) return;
        Desks.shows(desk, lookNow, lookWhy);
        if (lookNow === said) return;
        said = lookNow;
        console.info("Tlonix Sky: the look is " + { full: "Full", calm: "Calm", still: "Still" }[lookNow] + " (" + (choosing ? "chosen here: " : "") + lookWhy + "; " + (entry ? entry.id : "no World") + " on " + Screen.name + ")");
    }
    property string said: ""
    onLookNowChanged: { Qt.callLater(sayLook); mark = null; bad = 0; redraw(); }
    onLookWhyChanged: Qt.callLater(sayLook)
    onLookChanged: { insisted = false; if (resting && !choosing) { again.stop(); resting = false; held = false; } newWorld(); }
    // Rain, snow and wind are drawn often: what the computer can do then is counted apart (fastTier).
    readonly property int tier: quality >= 0 ? Math.min(3, quality) : fast ? Math.min(autoTier, fastTier) : autoTier
    readonly property real work: Desks.LEVELS[tier].work
    readonly property int ceiling: !entry ? 0 : fast ? 2 : 3
    // How many times a second a World has to come while it is measured, drawn twice over: twice as often as it
    // is drawn afterwards. At least 14: one drawing longer than that is felt in whatever else moves on the screen.
    function needed(finer) { return Math.max(14, Math.min(22, 2 * worldFps)) + (finer ? (fast ? 5 : 3) : 0); }
    // (More pixels than the screen has are for a computer that would not notice.)
    function wantedOf(level, finer) { return level > 2 ? Math.max(25, needed(finer)) : needed(finer); }
    readonly property real dpr: Math.min(1.5, Screen.devicePixelRatio)
    readonly property var scales: Desks.LEVELS.map(l => l.pixels)
    readonly property real scaleOfTier: scales[tier] * dpr
    readonly property real started: Date.now()
    readonly property int screenNumber: {
        const all = Qt.application.screens;
        for (let i = 0; i < all.length; i++) if (all[i].name === Screen.name) return i;
        return 0;
    }
    property string desk: ""
    property bool settled: false        // the shell has started and the World's shader is compiled: counting begins here
    property bool wanting: false        // a measurement is due, as soon as frames are even and it is this desktop's turn
    property bool wantFiner: false
    property real wantedAt: 0
    property bool uneven: false
    property bool probing: false
    property int asking: 0              // the tier a measurement asks about: the one drawn, or the next finer one
    property real probeBegan: 0
    property bool doubt: false          // the tier came too slowly once: it is being counted a second time
    property bool empty: false          // the World stands still and empty frames are counted: is the computer busy with something else?
    property int busy: 0                // how often in a row it was
    property var mark: null             // where a count began: { at, drawn, frames, fps }
    property int drawn: 0               // how often the World has been drawn
    property int fell: 0                // and what falls in front of it
    property real worldAt: 0            // when the World was last drawn (wall)
    property int bad: 0
    property var recent: []
    property var six: []
    property int sixes: 0
    property int drawnBefore: 0
    property real frameBegan: 0
    property real lastFrame: 0
    property int seenFrames: 0
    property int fails: 0
    property real failedAt: 0
    property int verdicts: 0
    property int retries: 0
    property bool judged: false         // this computer has been measured once: the next World starts from what it showed
    property bool trying: false         // a faster pace is on trial
    property int triedPace: 0
    function median(a) { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; }
    function shared() {
        if (fastTier !== Desks.fastTier()) fastTier = Desks.fastTier();
        if (pace !== Desks.pace()) pace = Desks.pace();
        if (entry) { const t = Desks.calmTier(entry.id, autoTier); if (t !== autoTier) { autoTier = t; mark = null; bad = 0; } }
        if (Desks.news !== newsTold) { newsTold = Desks.news; learned(Desks.learnt()); }
    }
    // The numbers an outcome rests on, for the journal.
    function told(got, asked, wanted, how) {
        const now = Date.now(), n = Desks.count(now);
        const where = [(entry ? entry.id : "no World") + " on " + Screen.name, Math.round(width) + "x" + Math.round(height),
                       "drawn at " + worldOut.textureSize.width + "x" + worldOut.textureSize.height];
        if (n > 1) where.push(n + " desktops drawing");
        if (fast) where.push(falling ? "rain or snow" : "wind");
        const count = [];
        if (got) count.push(got);
        if (wanted) count.push(wanted + " wanted");
        if (asked) count.push("of " + asked + " asked");
        if (how) count.push(how);
        if (uneven) count.push("frames were uneven");
        return "(" + where.join(", ") + (count.length ? ": " + count.join(", ") : "") + "; " + Math.round((now - started) / 1000) + " s after the wallpaper started)";
    }
    function perSecond(x) { return (Math.round(x * 10) / 10) + " a second"; }
    // Down: in fast weather every desktop steps, otherwise this one. Up: whatever held it down gives way.
    function setTier(t) {
        const now = Date.now();
        if (t < tier) { if (fast) Desks.setFastTier(t, now); else Desks.setCalmTier(entry.id, t, now); }
        else {
            if (autoTier < t) Desks.setCalmTier(entry.id, t, now);
            if (fast && Desks.fastTier() < t) Desks.setFastTier(t, now);
        }
        shared();
        Desks.changed(now);
    }
    function setPace(fps) { Desks.setPace(fps, Date.now()); shared(); }
    // Ask for a measurement: of the tier that is drawn, or (finer) of the next one up.
    function measure(finer) {
        if (!entry || !animate || !worldLive || quality >= 0 || at || probing) return;
        wantFiner = finer; wantedAt = Date.now(); wanting = true;
    }
    function even() {
        if (recent.length < 6) return false;
        return Math.max.apply(null, recent) <= 2.5 * median(recent) + 10;
    }
    function tryLook(now) {
        if (now - lastFrame > 3000) { wantedAt = now; return; }     // nothing is being drawn (the desktop is covered): nothing to count
        if (!even() && now - wantedAt < 30000) return;
        if (!Desks.take(desk, now)) return;
        wanting = false;
        if (wantFiner && !mayBeFiner(now)) { Desks.release(desk, now); return; }
        uneven = !even();
        asking = wantFiner ? tier + 1 : tier;
        doubt = false; mark = null; probeBegan = now; probing = true;
    }
    function mayBeFiner(now) { return tier < ceiling && (fast || (Desks.largest(desk) && Desks.mayBeFiner(entry.id, tier + 1, now))); }
    function endLook() { probing = false; empty = false; uneven = false; mark = null; bad = 0; Desks.release(desk, Date.now()); }
    // A measurement came out well. Is there more to ask for later?
    function passed() { askLater(); }
    function askLater() {
        // The first try soon: somebody may be looking at a World that could be sharper.
        if (tier < ceiling || pace < 30) { again.interval = retries === 0 ? 15000 : retries === 1 ? 5 * 60000 : 15 * 60000; retries += 1; again.restart(); }
        else retries = 0;
    }
    function failed(what) {
        const now = Date.now();
        if (probing) endLook();
        wanting = false; mark = null; bad = 0; six = []; sixes = 0;
        if (!choosing) {
            // Full by name: it stays. Said once; the look Calm is what would suit this computer.
            insisted = true;
            console.info("Tlonix Sky: this computer draws the World too slowly to move it well; it goes on moving, because the look Full was asked for. Calm would suit it better " + what);
            return;
        }
        fails += 1;
        if (fails === 1) failedAt = now;
        resting = true;
        Desks.changed(now);
        if (fails >= 2 && now - failedAt >= 60000) {
            const wait = verdicts === 0 ? 5 : 15;
            held = true; verdicts += 1;
            console.info("Tlonix Sky: this computer draws the World too slowly to move it; the look becomes Calm, the World a picture under a sky that goes on " + what + ". Measured again in " + wait + " minutes");
            again.interval = wait * 60000;
        } else {
            console.info("Tlonix Sky: the World came too slowly; it rests for a minute and is measured again " + what);
            again.interval = 60000;
        }
        again.restart();
    }
    // Twice a second while there is something to count.
    function watch() {
        const now = Date.now();
        shared();
        if (insisted) return;
        if (probing) probeStep(now);
        else if (wanting) tryLook(now);
        else guard(now);
    }
    // Too slow, once: something else may have been in the way. Look whether anything is, then count again.
    function doubtIt(now) { doubt = true; empty = true; mark = null; probeBegan = now; Desks.take(desk, now); }
    function emptyStep(now) {
        if (!mark) { if (now - probeBegan >= 300) mark = { at: now, frames: seenFrames }; return; }
        if (now - mark.at < 1500) return;
        const got = (seenFrames - mark.frames) * 1000 / (now - mark.at);
        empty = false; mark = null; probeBegan = now;
        if (got >= 20 || busy >= 3) { busy = 0; return; }
        busy += 1;
        putOff("the computer is busy with something else, so nothing is concluded; measured again soon " + told(perSecond(got), 30, 20, "empty frames"));
    }
    function putOff(why) {
        const again = wantFiner;
        console.info("Tlonix Sky: " + why);
        endLook();
        later.finer = again; later.interval = 20000 * busy; later.restart();
    }
    Timer { id: later; property bool finer: false; onTriggered: sky.measure(finer) }
    function probeStep(now) {
        if (empty) { emptyStep(now); return; }
        // The first drawings carry the second World's compilation: count from half a second on.
        if (!mark) {
            if (now - probeBegan >= 500) mark = { at: now, drawn: drawn, frames: seenFrames, fps: 30 };
            return;
        }
        if (now - mark.at < 2000) return;
        const got = (drawn - mark.drawn) * 1000 / (now - mark.at), nothing = seenFrames === mark.frames;
        const finer = asking > tier, plain = asking === 0, wanted = plain ? 4 : wantedOf(asking, finer);
        const what = told(perSecond(got), 30, wanted, plain ? "drawn as it is" : "drawn twice over");
        if (nothing) { const f = wantFiner; endLook(); measure(f); return; }      // covered meanwhile: ask again when frames come
        if (got >= wanted) busy = 0;
        if (got < wanted && !plain && !doubt) { doubtIt(now); return; }
        if (finer) {
            endLook();
            if (got < wanted) { Desks.refused(entry.id, asking, now); console.info("Tlonix Sky: tier " + asking + " would still be too slow, the World stays at tier " + tier + " " + what); }
            else { setTier(asking); console.info("Tlonix Sky: the World is drawn at tier " + tier + " again " + what); }
            passed();
        } else if (got >= wanted) {
            console.info("Tlonix Sky: the World keeps tier " + tier + " " + what);
            judged = true;
            Desks.manages(desk, entry.id + fast, tier, now);
            endLook();
            passed();
        } else if (!plain && busy < 3 && Desks.managedBy(desk, entry.id + fast, tier, now)) {
            busy += 1;
            putOff("another screen as large just managed tier " + tier + ", so nothing is concluded; measured again soon " + what);
        } else if (!plain) {
            setTier(tier - 1); judged = true;
            console.info("Tlonix Sky: the World is drawn at tier " + tier + " " + what + ", counted twice");
            asking = tier; doubt = false; mark = null; probeBegan = now; Desks.take(desk, now);    // and measured again there
        } else failed(what);
    }
    // All the while: does the World come as often as it is asked for?
    function guard(now) {
        // Another pace, another tier, another desktop measuring: what was counted across that says nothing, and neither does the count before it.
        if (mark && (mark.fps !== fps || mark.at < Desks.quietAt() || Desks.measuring(desk, now))) { mark = null; bad = 0; }
        const count = falling ? fell : drawn;                       // in rain, what is asked for as often as the clock says is the rain
        if (!mark) { mark = { at: now, drawn: count, frames: seenFrames, fps: fps }; return; }
        if (now - mark.at < Math.max(3000, 12000 / fps)) return;
        const got = (count - mark.drawn) * 1000 / (now - mark.at), nothing = seenFrames === mark.frames, asked = mark.fps;
        mark = null;
        if (nothing || got >= 0.8 * asked) { bad = 0; return; }      // drawn often enough, or not at all (the desktop is covered: that is not slowness)
        bad += 1;
        if (bad < 2) return;                                        // once is a hiccup
        bad = 0;
        const what = told(perSecond(got), asked, "", "twice in a row");
        if (fast && tier > 0) { setTier(tier - 1); console.info("Tlonix Sky: the World is drawn at tier " + tier + " " + what); }
        else if (Desks.slower(asked) > 0) { setPace(Desks.slower(asked)); console.info("Tlonix Sky: drawn " + pace + " times a second at most " + what); }
        else { failed(what); return; }
        if (trying) { trying = false; retries = 1; } else retries = 0;
        askLater();
    }
    Connections {
        target: sky.Window.window
        enabled: sky.moving && sky.worldLive && sky.quality < 0 && !sky.at && sky.entry !== null
        function onBeforeRendering() { if (!sky.frameBegan) sky.frameBegan = Date.now(); }
        function onFrameSwapped() {
            const now = Date.now(), took = sky.frameBegan ? now - sky.frameBegan : 0;
            sky.frameBegan = 0;
            sky.lastFrame = now;
            Desks.drew(sky.desk, now);
            sky.shared();
            sky.seenFrames += 1;
            if (sky.seenFrames <= 3 || !sky.settled || sky.insisted || sky.phase !== "") return;    // the first frames carry a shader's compilation; a starting shell is not judged, nor a journey
            sky.recent.push(took);
            if (sky.recent.length > 6) sky.recent.shift();
            // Was this frame a drawing of the World, or one of Qt's empty ones (it shows each drawing twice)?
            const world = sky.drawn !== sky.drawnBefore;
            sky.drawnBefore = sky.drawn;
            if (!world) return;
            // A tenth of a second for a drawing, for six in a row and the six after them: no screen's refresh
            // explains that, only a computer too slow for this. (Two tenths while it is drawn twice over.)
            sky.six.push(took);
            if (sky.six.length < 6) return;
            const six = sky.six;
            sky.six = [];
            if (sky.median(six) <= (sky.probing && sky.asking > 0 ? 200 : 100)) { sky.sixes = 0; return; }
            sky.sixes += 1;
            if (sky.sixes < 2) return;
            sky.sixes = 0;
            const what = sky.told("six drawings took " + six.join(", ") + " ms, and the six before as long", 0, "", "");
            if (sky.tier > 0) {
                if (sky.probing) sky.endLook();
                sky.setTier(0);
                console.info("Tlonix Sky: the World is drawn at tier " + sky.tier + " " + what);
            } else sky.failed(what);
        }
    }
    Timer { interval: 500; running: sky.moving && sky.worldLive && sky.settled && sky.phase === "" && sky.quality < 0 && !sky.at && sky.entry !== null; repeat: true; onTriggered: sky.watch() }
    // After a rest, or a while after a verdict or a step down: measure again, or ask for more.
    Timer {
        id: again
        onTriggered: {
            const now = Date.now();
            if (sky.resting) {
                well.restart();
                sky.resting = false; sky.held = false; sky.seenFrames = 0; sky.recent = []; sky.six = []; sky.sixes = 0; sky.mark = null; sky.bad = 0;
                Desks.changed(now);
                sky.measure(false);
            } else if (sky.trying && sky.pace < sky.triedPace) {
                // Another desktop's count gave the faster pace up again.
                sky.trying = false; sky.retries = 1; sky.askLater();
            } else if (sky.pace < 30 && sky.fps >= sky.pace && (sky.trying || Desks.mayTry(now))) {
                // A faster pace is simply tried: if it does not come, the count gives it up again within
                // seconds, and the next try waits a quarter of an hour. If it holds, the next step follows.
                sky.setPace(Desks.faster(sky.pace));
                console.info("Tlonix Sky: trying " + sky.pace + " times a second again " + sky.told("", 0, "", ""));
                sky.trying = true; sky.triedPace = sky.pace;
                again.interval = 30000; again.restart();
            } else if (sky.mayBeFiner(now) && (sky.trying || Desks.mayTry(now))) { sky.trying = false; sky.measure(true); }
            else { sky.trying = false; sky.askLater(); }
        }
    }
    // A World that has moved for two minutes since it last rested has a clean slate again.
    Timer { id: well; interval: 120000; onTriggered: if (!sky.resting) { sky.fails = 0; sky.verdicts = 0; } }
    function newWorld() {
        if (probing) endLook();
        again.stop(); well.stop(); later.stop(); verdicts = 0; busy = 0;
        // A World begins at the tier it names; one arrived at from another World, no finer than this
        // computer drew that one (it asks for more itself, in five minutes).
        // And where it was shown before, at what was found out then.
        autoTier = entry ? Desks.calmTier(entry.id, judged ? Math.min(entry.tier, autoTier) : entry.tier) : 1;
        sized();
        resting = false; held = false; settled = false; wanting = false; uneven = false; insisted = false;
        fails = 0; retries = 0; trying = false; seenFrames = 0; bad = 0; recent = []; six = []; sixes = 0; mark = null;
        // A moment after a World appears (its shader compiled, its first frame drawn); after the
        // shell's own start, which is longer; and each screen a little after the one before it.
        firstLook.interval = Math.max(3000, 25000 - (Date.now() - started)) + 4000 * screenNumber;
        firstLook.restart();
    }
    onEntryChanged: if (begun) newWorld()
    function sized() { if (desk) Desks.size(desk, entry ? entry.id : "", width * height * dpr * dpr); }
    onWidthChanged: sized()
    onHeightChanged: sized()
    onQualityChanged: { judged = false; newWorld(); }
    onFastChanged: {
        mark = null; bad = 0; retries = 0;
        // Other weather, other cost: a World that is a picture by verdict is measured soon, one drawn coarsely or seldom asks for more.
        if (held) { again.interval = 3000; again.restart(); }
        else if (!resting && settled) askLater();
    }
    Timer { id: firstLook; onTriggered: { if (sky.phase !== "") { interval = 3000; restart(); return; } sky.settled = true; sky.measure(false); } }
    Component.onDestruction: Desks.leave(desk)

    // ── underneath: if no shader can run, the hour's colour remains ──────
    Rectangle {
        anchors.fill: parent
        color: Qt.rgba(sky.srgb(0.5 * (sky.u.uSkyZenith[0] + sky.u.uSkyHorizon[0])), sky.srgb(0.5 * (sky.u.uSkyZenith[1] + sky.u.uSkyHorizon[1])),
                       sky.srgb(0.5 * (sky.u.uSkyZenith[2] + sky.u.uSkyHorizon[2])), 1)
    }
    // An empty frame: one pixel of the plain colour underneath, a hair lighter and back.
    Rectangle {
        id: pulse
        width: 1; height: 1; color: "black"; opacity: 0.01
        Timer { interval: 33; repeat: true; running: sky.empty; onTriggered: pulse.opacity = 0.03 - pulse.opacity }
    }
    // Any texture, for a pass that declares a picture it does not use.
    Rectangle { id: nothing; width: 2; height: 2; color: "transparent"; visible: false }
    ShaderEffectSource { id: none; sourceItem: nothing; width: 2; height: 2; visible: false }

    // The measurement's extra load, kept under everything and there only while
    // measuring: the World once more, at as many pixels as make the frame cost
    // twice the World at the tier asked about (its own pixels again when that
    // is the tier drawn). The lowest tier is measured without it.
    Loader {
        id: probeFx
        active: sky.probing && sky.asking > 0 && sky.entry !== null
        onLoaded: { item.apply(sky.u); sky.redraw(); }
        sourceComponent: WorldEffect {
            visible: false
            width: sky.width; height: sky.height
            fragmentShader: sky.shaderOf(sky.entry)
            uResolution: Qt.vector2d(probeOut.textureSize.width, probeOut.textureSize.height)
            uTime: sky.worldTime + 1800; uTier: Desks.LEVELS[sky.asking].work; uSkyTex: 1
            uSky: skyOut; uBake: bakeFx.item ? bakeOut : none
        }
    }
    ShaderEffectSource {
        id: probeOut
        width: 1; height: 1
        visible: probeFx.item !== null
        sourceItem: probeFx.item ? probeFx.item : nothing
        readonly property real side: sky.dpr * Math.sqrt(Math.max(0.25, 2 * Math.pow(sky.scales[Math.max(sky.asking, sky.tier)], 2) - Math.pow(sky.scales[sky.tier], 2)))
        textureSize: Qt.size(Math.max(2, Math.round(sky.width * side)), Math.max(2, Math.round(sky.height * side)))
        live: false
    }

    // ── the sky ─────────────────────────────────────────────────────────
    // The stars are where they are tonight (Heavens.qml): from right ascension and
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
    // The other way: the direction, [RA, Dec] in degrees, seen at a point of the frame.
    function fromFrame(px, py) {
        const m = u.uCelestial, x = (px / width - 0.5) * 2 * aspect * comp.fov, y = (1 - py / height - comp.horizon) * 2 * comp.fov, n = Math.hypot(x, y, 1);
        const v = [0, 1, 2].map(k => (m[4 * k] * x + m[4 * k + 1] * y + m[4 * k + 2]) / n);
        return [Math.atan2(v[1], v[0]) * 180 / Math.PI, Math.asin(Math.max(-1, Math.min(1, v[2]))) * 180 / Math.PI];
    }
    // Stars are out when the Sun is well down and the air is clear.
    // Cloud and fog dim them and never put them out (the light model says how much of either is drawn at night).
    readonly property real starry: u.uNight * (1 - 0.5 * u.uCloud) * (1 - 0.4 * u.uFog)
    // The molecules in view now, by name (previews say so).
    readonly property var moleculesInView: molecules.named ? [molecules.named] : []
    // What a molecule never crosses: the Moon and the emblem.
    readonly property var keepClear: {
        const out = [];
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
            Heavens {
                id: heavens
                anchors.fill: parent
                toFrame: sky.toFrame
                turned: [sky.u.uCelestial, sky.width, sky.height, sky.comp]
                julian: Astro.julian(sky.skyNow)
                moving: sky.settle < 1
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
                zone: Qt.rect(width * 0.03, height * 0.05, width * 0.94, height * ((1 - sky.comp.horizon) * 0.86 - 0.05))
                busy: heavens.busy.concat(sky.keepClear)
                toFrame: sky.toFrame
                fromFrame: sky.fromFrame
                turned: heavens.figures
            }
        }
    }
    // What is seen, in its order: the sky, the World, the rain, whoever flies past.
    // (One item, so that on the way to another World it can be kept as one picture.)
    Item { id: scene; anchors.fill: parent }
    ShaderEffectSource {
        id: skyOut
        parent: scene
        anchors.fill: parent
        sourceItem: skyStage
        hideSource: true
        live: true
        smooth: true
        // As fine as the rain, and no finer: left alone it is every pixel of a dense screen, at every step of the clock.
        textureSize: Qt.size(Math.max(2, Math.round(width * sky.dpr)), Math.max(2, Math.round(height * sky.dpr)))
    }

    // ── the World ───────────────────────────────────────────────────────
    // Each pass is there only while it has something to draw.
    Loader {
        id: bakeFx
        active: sky.entry !== null && !!sky.entry.bake
        // "frame": what the World found at each of its pixels. It stands still, so it is searched once for this size and lens.
        readonly property bool frame: active && sky.entry.bake.size === "frame"
        readonly property size size: frame ? worldOut.textureSize : active ? Qt.size(sky.entry.bake.size[0], sky.entry.bake.size[1]) : Qt.size(2, 2)
        onLoaded: { item.apply(sky.u); bakeOut.scheduleUpdate(); sky.redraw(); }
        sourceComponent: WorldEffect {
            visible: false
            width: bakeFx.size.width; height: bakeFx.size.height
            fragmentShader: Qt.resolvedUrl("../worlds/" + sky.entry.id + ".bake.frag.qsb")
            uTime: 0; uTier: bakeFx.frame ? sky.work : 2; uSkyTex: 0
            uSky: none; uBake: none
            blending: false
            onUResolutionChanged: bakeOut.scheduleUpdate()
            onUHorizonChanged: bakeOut.scheduleUpdate()
            onUFovChanged: bakeOut.scheduleUpdate()
            onUTierChanged: bakeOut.scheduleUpdate()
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
        live: false                    // once a day, when the seed changes; or when the size or the lens does
        onScheduledUpdateCompleted: { sky.bakedThen = true; sky.redraw(); }
        mipmap: !bakeFx.frame
        smooth: !bakeFx.frame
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
            fragmentShader: sky.shaderOf(sky.entry)
            uResolution: Qt.vector2d(worldOut.textureSize.width, worldOut.textureSize.height)
            uTime: sky.worldTime; uTier: sky.work; uSkyTex: 1
            uSky: skyOut; uBake: bakeFx.item ? bakeOut : none
            onStatusChanged: {
                if (status === ShaderEffect.Error) console.warn("Tlonix Sky: the World " + sky.entry.id + " did not load, showing the sky alone. " + log);
                sky.redraw();
            }
        }
    }
    ShaderEffectSource {
        id: worldOut
        parent: scene; z: 1
        anchors.fill: parent
        // (Not while the rings show it: they draw it themselves, beside the World that was.)
        visible: shown && !softly.visible
        readonly property bool shown: worldFx.item !== null && worldFx.item.status !== ShaderEffect.Error && !(sky.how === "through" && (sky.phase === "arriving" || sky.phase === "rings"))
        sourceItem: worldFx.item ? worldFx.item : nothing
        hideSource: worldFx.item !== null
        live: false
        smooth: true
        onScheduledUpdateCompleted: sky.drawn += 1
        // At the tier's size: fewer pixels drawn, stretched over the same screen.
        textureSize: Qt.size(Math.max(2, Math.round(width * sky.scaleOfTier)), Math.max(2, Math.round(height * sky.scaleOfTier)))
        onTextureSizeChanged: sky.redraw()
    }
    // Fewer pixels than the screen has are not stretched but painted: soft where there are few, crisp where they nearly suffice.
    ShaderEffect {
        id: softly
        parent: scene; z: 1
        anchors.fill: parent
        visible: worldOut.shown && sky.tier < 2 && (sky.phase === "" || sky.settling) && status !== ShaderEffect.Error
        fragmentShader: Qt.resolvedUrl("../shaders/soft.frag.qsb")
        property variant world: worldOut
        property vector2d grid: Qt.vector2d(worldOut.textureSize.width, worldOut.textureSize.height)
        property real keen: sky.tier > 0 ? 0.7 : 0.2
        // While something falls in front of it, it is kept as a picture: painted when the World is, not with every drop.
        layer.enabled: sky.falling
    }
    Loader {
        id: veilFx
        anchors.fill: parent
        active: sky.falling
        onLoaded: { item.apply(sky.u); sky.redraw(); }
        sourceComponent: WorldEffect {
            fragmentShader: Qt.resolvedUrl("../worlds/_veil.frag.qsb")
            uResolution: Qt.vector2d(veilOut.textureSize.width, veilOut.textureSize.height)
            uTime: sky.worldTime; uTier: sky.work; uSkyTex: 1
            uSky: skyOut; uBake: none
            onStatusChanged: sky.redraw()
        }
    }
    ShaderEffectSource {
        id: veilOut
        parent: scene; z: 3
        anchors.fill: parent
        visible: veilFx.item !== null
        sourceItem: veilFx.item ? veilFx.item : nothing
        hideSource: veilFx.item !== null
        live: false
        smooth: true
        onScheduledUpdateCompleted: sky.fell += 1
        textureSize: Qt.size(Math.max(2, Math.round(width * sky.dpr)), Math.max(2, Math.round(height * sky.dpr)))
        onTextureSizeChanged: sky.redraw()
    }
    // Everything again: the sky has changed, or a size, or a shader has arrived.
    function redraw() {
        worldAt = wall;
        worldOut.scheduleUpdate();
        if (veilFx.item) veilOut.scheduleUpdate();
        if (probeFx.item) probeOut.scheduleUpdate();
    }
    // The clock has moved on. Full: the World again. Calm: only what falls
    // (the sky, which is not kept as a picture of its own, follows by itself).
    onWorldTimeChanged: {
        if (settling) settle = Math.min(1, (wall - settleBegan) / settleSeconds);
        // (Half a step early is on time: the clock's own steps are no finer.)
        if (probing || settling || (worldLive && (!falling || Math.abs(wall - worldAt) >= 1 / worldFps - 0.5 / fps))) redraw();
        else if (veilFx.item) veilOut.scheduleUpdate();
        if (settling && settle >= 1) landed();
    }

    Visitors {
        parent: scene; z: 4
        anchors.fill: parent
        sunElev: sky.sun.elev
        calm: sky.rain === 0 && sky.snow === 0 && sky.fog === 0
        // Only in Full: whoever passes is drawn many times a second while they cross, the World behind is not.
        animate: sky.moving && sky.worldLive
        force: sky.forceVisitor
        list: sky.entry ? sky.entry.visitors : undefined
        fov: sky.comp.fov; horizon: sky.comp.horizon
    }

    // ── the emblem: the Tlonix rotorelief, small, faint, turning slowly ──
    // One question decides where it is, whether it is drawn and whether it is
    // a door: which is the first of its places with nothing in the way? A
    // place is a square big enough for all the emblem wanders in it, so what
    // is true of the place is true wherever in it the emblem is. Drawn means
    // it can be clicked: there is no emblem that is only a picture.
    readonly property real shortSide: Math.min(width, height)
    readonly property point roam: Qt.point(0.012 * shortSide, 0.010 * shortSide)
    // How far the door reaches past the emblem on every side: on a small screen the emblem is less than a finger can hit (44).
    readonly property real reach: Math.max(0, (44 - emblem.size) / 2)
    // The World's own places first (its manifest's `safe` spots, best first:
    // never on the thing it is about); then, for a desktop full of icons, the
    // edges of the screen.
    readonly property var edges: [[0.9, 0.1], [0.9, 0.72], [0.7, 0.1], [0.9, 0.42], [0.06, 0.72], [0.45, 0.72], [0.5, 0.1], [0.3, 0.72]]
    function placesOf(composition) { return composition.safe.concat(edges); }
    // Whether the desktop holds something of its own (an icon, a widget) in a
    // rectangle of the screen: given by the desktop around the wallpaper, and
    // asked again whenever `coveredTick` moves.
    property var covered: null
    property int coveredTick: 0
    function free(place) {
        const x = place[0] * width, y = place[1] * height, cx = x + emblem.size / 2, cy = y + emblem.size / 2, keep = 0.13 * shortSide;
        const far = (p, up) => !up || Math.hypot(p.x * width - cx, p.y * height - cy) > keep;
        return far(moonPos, moon.elev > -2) && far(sunPos, sun.elev > -2)
            && !(covered && covered(x - roam.x - reach, y - roam.y - reach, emblem.size + 2 * (roam.x + reach), emblem.size + 2 * (roam.y + reach)));
    }
    readonly property int wantedSpot: {
        coveredTick;
        const places = placesOf(comp), mine = places.map(free);
        return desk && emblemOn && width > 2 ? Desks.samePlace(desk, JSON.stringify(places), mine) : mine.indexOf(true);
    }
    property int spot: 0
    // (Not while the desktop is still finding its size: then it simply is where it belongs.)
    property bool ready: false
    Timer { interval: 2000; running: true; onTriggered: { sky.ready = true; sky.sayDoor(); } }
    // Where the door is, for the journal (and for whoever has to find it without eyes: the checks).
    function sayDoor() {
        if (at || !emblemOn || spot < 0 || width < 2) return;
        console.info("Tlonix Sky: the emblem, the door to the next World, is at " + Math.round(emblem.x + emblem.size / 2) + "," + Math.round(emblem.y + emblem.size / 2) + " of " + Math.round(width) + "x" + Math.round(height) + ", " + Math.round(emblem.size) + " wide (on " + Screen.name + ")");
    }
    onWantedSpotChanged: if (phase !== "") return; else if (ready) changeSpot.restart(); else spot = wantedSpot
    function rehome() { emblem.home = placesOf(compThere)[Math.max(0, spot)]; }
    onSpotChanged: if (phase === "") rehome()
    onCompThereChanged: if (phase === "") rehome()
    // Out, across, in: it is never seen travelling.
    SequentialAnimation {
        id: changeSpot
        NumberAnimation { target: emblem; property: "shown"; to: 0; duration: sky.moving ? 4000 : 0 }
        ScriptAction { script: { sky.spot = sky.wantedSpot; sky.sayDoor(); } }
        NumberAnimation { target: emblem; property: "shown"; to: 1; duration: sky.moving ? 6000 : 0 }
    }
    // It is also the door to the other Worlds. When the pointer rests on it, it
    // answers, quietly: it grows clearer, turns a quarter of the way round, and
    // a little moon gold gathers behind it. A click goes through (travel, below).
    // Where it is and how big, for whoever watches the pointer. Shut while the emblem is on its way to another
    // place: what was put in its way has the pointer at once.
    readonly property rect door: emblemOn && spot >= 0 && spot === wantedSpot && phase === "" ? Qt.rect(emblem.x - reach, emblem.y - reach, emblem.size + 2 * reach, emblem.size + 2 * reach) : Qt.rect(0, 0, 0, 0)
    property real warmth: (hovered && phase === "") || phase === "calling" ? 1 : 0
    Behavior on warmth { NumberAnimation { duration: sky.animate ? 900 : 0; easing.type: Easing.InOutSine } }
    // And when it is called (a click, the key, a word): at once, a little brighter still, so the wish is seen to be heard.
    property real called: 0
    NumberAnimation { id: calling; target: sky; property: "called"; from: 0; to: 1; duration: 180; easing.type: Easing.OutQuad }
    Timer { id: heard; interval: 200; onTriggered: sky.leave() }
    // The gold behind it: nothing unless the pointer is there. (Its own item: it fades on while the rings already grow.)
    Shape {
        x: emblem.x + emblem.size / 2 - width / 2; y: emblem.y + emblem.size / 2 - height / 2
        width: emblem.size * 3.2; height: width
        visible: sky.emblemOn && sky.spot >= 0 && opacity > 0.004
        opacity: sky.warmth
        ShapePath {
            strokeColor: "transparent"
            fillGradient: RadialGradient {
                centerX: emblem.size * 1.6; centerY: emblem.size * 1.6; focalX: centerX; focalY: centerY
                centerRadius: emblem.size * 1.6
                // A bell, so that it has no rim: it thins out into the sky.
                GradientStop { position: 0.0; color: Qt.rgba(0.910, 0.753, 0.478, 0.30) }
                GradientStop { position: 0.2; color: Qt.rgba(0.910, 0.753, 0.478, 0.215) }
                GradientStop { position: 0.4; color: Qt.rgba(0.910, 0.753, 0.478, 0.11) }
                GradientStop { position: 0.6; color: Qt.rgba(0.910, 0.753, 0.478, 0.042) }
                GradientStop { position: 0.8; color: Qt.rgba(0.910, 0.753, 0.478, 0.011) }
                GradientStop { position: 1.0; color: Qt.rgba(0.910, 0.753, 0.478, 0.0) }
            }
            PathAngleArc { centerX: emblem.size * 1.6; centerY: emblem.size * 1.6; radiusX: emblem.size * 1.6; radiusY: emblem.size * 1.6; startAngle: 0; sweepAngle: 360 }
        }
    }
    property real quarter: 0
    NumberAnimation { id: quarterTurn; target: sky; property: "quarter"; duration: 2600; easing.type: Easing.InOutSine }
    onHoveredChanged: if (hovered && animate && phase === "") { quarterTurn.stop(); quarterTurn.from = quarter; quarterTurn.to = Math.ceil((quarter + 1) / 90) * 90; quarterTurn.start(); }
    Item {
        id: emblem
        readonly property real size: sky.shortSide * 0.065
        property real shown: 1
        // Its place, as fractions of the screen. It keeps the old World's place until a journey is over (rehome):
        // the rings start where it stood. (With nowhere to stand, the Sun and the Moon in both places, they start from the first.)
        property var home: [0.06, 0.1]
        readonly property real c: sky.life + sky.dayIndex * 1000
        readonly property real turned: -sky.life * 1.5 - sky.quarter    // one turn in four minutes: slow enough to step with the World's own frames
        readonly property real faint: 0.16 + 0.09 * Math.sin(c * 0.0029) * Math.sin(c * 0.00091 + 1.3)
        width: size; height: size
        visible: sky.emblemOn && sky.spot >= 0 && opacity > 0.004 && sky.phase !== "rings" && !(sky.phase === "arriving" && sky.how !== "fade")    // (from then on the rings draw it)
        x: home[0] * sky.width + sky.roam.x * Math.sin(c * 0.0021 + 1.0)
        y: home[1] * sky.height + sky.roam.y * Math.sin(c * 0.0013 + 2.0)
        opacity: shown * Math.min(0.9, faint + (0.62 - faint) * sky.warmth + 0.3 * sky.called)
        Image {
            anchors.fill: parent
            source: "../art/emblem.svg"
            sourceSize: Qt.size(emblem.size * 2, emblem.size * 2)
            smooth: true; mipmap: true
            rotation: emblem.turned
        }
    }

    // ── the way to another World ────────────────────────────────────────
    // `wanted` is where to be, `entry` is where we are. When they differ:
    //
    //   calling    a fifth of a second: the emblem brightens, so the wish is
    //              seen to be heard before anything has to be made ready
    //   leaving    a picture is taken of what stands (ghost), one frame
    //   arriving   the new World's shader is set, and its first frames are
    //              drawn out of sight, behind that picture
    //              (a World's shader, the first time it is ever used on a
    //              computer, takes a second or two to make ready)
    //   rings      1.5 seconds: the emblem's circles grow from where it stood
    //              until they hold the screen, and the new World shows through
    //              them (portal). Or, where that is too much: fading, a plain
    //              cross-fade
    //   settling   the eye, which stepped through looking where it had looked,
    //              turns to where the new World is composed, in three seconds
    //
    // How, by what the computer and the person allow:
    //   through  the look Full, on a computer that keeps twenty frames a second:
    //            the picture is of the World alone, the sky stays what it was
    //            and where it was for the whole way (it is the same sky), and
    //            only afterwards does the horizon move (settling)
    //   window   the look Calm, or a slower computer: the picture is the whole
    //            frame, the rings open onto the new one, already in its place
    //   fade     the look Still, reduced motion, and a World that changed by
    //            itself at midnight: the whole frame, cross-faded (0.6 s when
    //            asked for, four when not)
    // Nothing is ever shown that is not a finished picture: the old one stays
    // until the new one has been drawn. A wish made on the way is kept, and
    // followed when this journey ends. The way is timed by the clock on the
    // wall, not by frames drawn: on a slow computer it has fewer frames, not
    // more seconds, and a computer that slept wakes up arrived. Whatever
    // happens (a shader failed, nothing is being drawn because the desktop is
    // covered), no step of the way lasts longer than eight seconds (thirty,
    // where it waits for the new World's first drawing): then the new World
    // simply stands there.
    property bool begun: false
    property string asked: ""
    property string phase: ""
    property string how: ""
    property bool wishedFor: false
    readonly property bool settling: phase === "settling"
    readonly property real settleSeconds: 3
    property real settleBegan: 0
    property real ring: 0
    property int drawnThen: 0
    property bool bakedThen: true
    property var from: null
    // What the rings start from: where the emblem stood, how it was turned, how strongly it was drawn.
    property point ringPin: Qt.point(0, 0)
    property real ringTurn: 0
    property real ringInk: 0
    function idOf(e) { return e ? e.id : "none"; }
    // The World after the one we are going to, as a word for `world`: round the list, and "today" where the day's own World comes up.
    function next() {
        if (!wanted) return "today";
        const n = worlds[(worlds.indexOf(byId(wanted.id)) + 1) % worlds.length];
        return n.id === todays.id ? "today" : n.id;
    }
    onWantedChanged: travel()
    onPhaseChanged: if (phase === "") patience.stop(); else patience.restart()
    // The clock stopped on the way (motion was switched off, the look became Still): the eye is simply there.
    onMovingChanged: if (!moving && settling) { settle = 1; landed(); }
    function travel() {
        if (!begun) return;
        const wish = world !== asked;         // somebody asked; otherwise the day turned
        if (phase !== "") return;             // on the way: looked at again on landing
        asked = world;
        if (idOf(entry) === idOf(wanted)) {
            // Another draft of the World that stands (each has a folder of its own): it takes its place.
            if (!entry || (entry.folder === wanted.folder && JSON.stringify(entry.day) === JSON.stringify(wanted.day))) return;
        }
        if (!travels || width < 2 || height < 2) { compFrom = null; settle = 1; entry = wanted; return; }
        how = !animate || lookNow === "still" || !wish ? "fade" : lookNow === "full" && pace >= 20 && !resting ? "through" : "window";
        fadeTime = wish ? 600 : animate ? 4000 : 600;
        wishedFor = wish;
        from = entry;
        changeSpot.stop(); quarterTurn.stop(); arriving.stop();
        arrivalHud = false; arrivalHudTimer.stop();
        if (how === "fade" || !emblemOn || spot < 0) { leave(); return; }
        phase = "calling";
        calling.restart(); heard.restart();
    }
    function leave() {
        if (phase !== "" && phase !== "calling") return;
        const on = emblemOn && spot >= 0, turn = emblem.turned * Math.PI / 180, s = emblem.size / 100;
        // The point the emblem's circles close on, in its own drawing (63.787, 54.673 of 100), where it is on the screen now.
        const dx = 13.787 * s, dy = 4.673 * s;
        ringPin = Qt.point(emblem.x + emblem.size / 2 + dx * Math.cos(turn) - dy * Math.sin(turn), emblem.y + emblem.size / 2 + dx * Math.sin(turn) + dy * Math.cos(turn));
        ringTurn = turn % (2 * Math.PI);
        ringInk = on ? emblem.opacity : 0;
        ring = 0;
        phase = "leaving";
    }
    // The picture is taken: now the World may change behind it.
    function taken() {
        if (phase !== "leaving") return;
        compFrom = { horizon: comp.horizon, fov: comp.fov };
        settle = how === "through" ? 0 : 1;
        drawnThen = drawn; bakedThen = !(wanted && wanted.bake);
        phase = "arriving";
        entry = wanted;
        if (!entry) arrive.restart();
    }
    // The new World has been drawn (twice: the second time with everything it needs in place).
    onDrawnChanged: if (phase === "arriving" && bakedThen && drawn - drawnThen >= (moving && worldLive ? 2 : 1)) arrive.restart()
    Timer { id: arrive; interval: 60; onTriggered: sky.open() }
    function open() {
        if (phase !== "arriving") return;
        console.info("Tlonix Sky: from " + idOf(from) + " to " + idOf(entry) + " (" + ({ through: "through the rings", window: "through the rings, the whole frame", fade: "a cross-fade" })[how] + "; on " + Screen.name + ")");
        stepBegan = Date.now();
        if (how === "fade") { phase = "fading"; away.duration = Math.min(600, fadeTime); away.restart(); return; }
        phase = "rings";
        emblem.shown = 0; called = 0;
        if (ringHold >= 0) { ring = ringHold; patience.stop(); }      // (a preview's stop on the way: it stays)
    }
    // Every frame of the way: how far it is by the clock.
    property real stepBegan: 0
    readonly property real ringSeconds: 1.5
    property real fadeTime: 600
    property real ghostInk: 1
    FrameAnimation {
        running: (sky.phase === "rings" && sky.ringHold < 0) || sky.phase === "fading"
        onTriggered: {
            const t = Date.now() - sky.stepBegan;
            if (sky.phase === "rings") {
                sky.ring = Math.max(0, Math.min(1, t / (sky.ringSeconds * 1000)));
                if (sky.ring >= 1) sky.through();
            } else {
                const x = Math.max(0, Math.min(1, t / sky.fadeTime));
                sky.ghostInk = 1 - x * x * (3 - 2 * x);
                if (x >= 1) sky.through();
            }
        }
    }
    NumberAnimation { id: away; target: emblem; property: "shown"; to: 0 }
    // The rings have passed, or the old picture has faded: the new World stands.
    function through() {
        if (phase !== "rings" && phase !== "fading") return;
        if (how === "through" && moving) { settleBegan = wall; phase = "settling"; }
        else { settle = 1; landed(); }
    }
    function landed() {
        arrive.stop(); away.stop(); calling.stop(); heard.stop();
        compFrom = null; settle = 1; ghostInk = 1; ring = 0; called = 0; from = null;
        phase = "";
        // The emblem comes back where the new World leaves room for it: as slowly as it always comes when the
        // day turned, sooner when somebody asked (who may want to go on, and has to find it again).
        spot = wantedSpot; rehome(); sayDoor();
        if (emblem.shown < 1) { arriving.duration = !moving ? 0 : wishedFor ? 1800 : 6000; arriving.restart(); }
        if (!at && wishedFor) { arrivalHud = true; arrivalHudTimer.restart(); }
        travel();
    }
    NumberAnimation { id: arriving; target: emblem; property: "shown"; to: 1 }
    Timer {
        id: patience
        // A World met for the first time has to be made ready by the graphics driver: seconds with a graphics
        // card, many of them without one. The steps that only wait for the clock get eight.
        interval: sky.phase === "arriving" ? 30000 : 8000
        onTriggered: {
            if (sky.phase === "") return;
            console.info("Tlonix Sky: the way to " + sky.idOf(sky.wanted) + " took too long (" + sky.phase + "); the World simply stands there now");
            if (sky.phase === "calling" || sky.phase === "leaving") { sky.phase = "arriving"; sky.entry = sky.wanted; }
            sky.landed();
        }
    }
    // The World that was (through), or the whole frame that was (window, fade), kept as it stood.
    Loader {
        id: ghost
        anchors.fill: parent
        active: sky.phase === "leaving" || sky.phase === "arriving" || sky.phase === "rings" || sky.phase === "fading"
        onLoaded: item.scheduleUpdate()
        sourceComponent: ShaderEffectSource {
            readonly property bool whole: sky.how !== "through"
            sourceItem: whole ? scene : worldOut
            live: false
            textureSize: whole ? skyOut.textureSize : worldOut.textureSize
            // Seen as itself only when it fades; the rings draw it otherwise.
            visible: sky.how === "fade"
            opacity: sky.phase === "fading" ? sky.ghostInk : 1
            onScheduledUpdateCompleted: sky.taken()
        }
    }
    Loader {
        id: portal
        // Through: inside the scene, between the World and the rain. The whole frame: over the scene, never
        // inside it, because then the picture it opens (ghost) is taken of the scene, and must not hold it.
        parent: sky.how === "through" ? scene : sky
        z: sky.how === "through" ? 2 : 0
        anchors.fill: parent
        active: sky.how !== "fade" && (sky.phase === "leaving" || sky.phase === "arriving" || sky.phase === "rings")
        sourceComponent: ShaderEffect {
            fragmentShader: Qt.resolvedUrl("../shaders/portal.frag.qsb")
            property variant a: ghost.item ? ghost.item : none
            property variant b: sky.how === "through" ? worldOut : none
            property real p: sky.ring
            property real whole: sky.how === "through" ? 0 : 1
            // Nothing while the picture is being taken (this frame also readies the shader, out of sight).
            property real on: sky.phase === "leaving" ? 0 : 1
            property real unit: emblem.size / 100
            property real turn: sky.ringTurn
            property real reach: Math.max(Math.hypot(pin.x, pin.y), Math.hypot(width - pin.x, pin.y), Math.hypot(pin.x, height - pin.y), Math.hypot(width - pin.x, height - pin.y))
            property real ink: sky.ringInk
            property vector2d size: Qt.vector2d(width, height)
            property vector2d pin: Qt.vector2d(sky.ringPin.x, sky.ringPin.y)
        }
    }
    // ── active World HUD: minimal dark-glass pill with moon-gold dot ────
    // Shown gently when hovering the emblem, and for 3.5 seconds as a calm
    // arrival caption after teleporting to a new World (real desktop only,
    // so static preview renders stay clean unless hovered).
    readonly property string worldTitle: entry ? Words.of(entry.name || entry.title || entry.id) : Words.t("Only the sky")
    property bool arrivalHud: false
    readonly property bool hudVisible: (hovered || arrivalHud) && phase === "" && width > 200
    Timer { id: arrivalHudTimer; interval: 3500; onTriggered: sky.arrivalHud = false }

    Rectangle {
        id: worldHud
        z: 10
        visible: opacity > 0.004
        opacity: sky.hudVisible ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: sky.animate ? 420 : 0; easing.type: Easing.InOutSine } }
        radius: height / 2
        color: Qt.rgba(11 / 255, 13 / 255, 18 / 255, 0.78)
        border.width: 1
        border.color: Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.28)
        width: hudRow.implicitWidth + 28
        height: Math.max(30, hudRow.implicitHeight + 14)
        readonly property bool besideEmblem: sky.emblemOn && sky.spot >= 0
        readonly property real preferredX: besideEmblem
            ? (emblem.x + emblem.size + 14 + width <= sky.width - 24
               ? emblem.x + emblem.size + 14
               : emblem.x - width - 14)
            : (sky.width - width) / 2
        readonly property real preferredY: besideEmblem
            ? emblem.y + (emblem.size - height) / 2
            : Math.max(24, sky.height * 0.06)
        x: Math.max(20, Math.min(sky.width - width - 20, preferredX))
        y: Math.max(20, Math.min(sky.height - height - 20, preferredY))

        Row {
            id: hudRow
            anchors.centerIn: parent
            spacing: 9
            Rectangle {
                width: 7
                height: 7
                radius: 3.5
                anchors.verticalCenter: parent.verticalCenter
                color: "#e8c07a"
            }
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: sky.worldTitle
                color: "#ece8df"
                font.family: "Inter"
                font.pixelSize: Math.round(13 * sky.letters)
                font.weight: Font.Medium
                font.letterSpacing: 0.3
                renderType: Text.NativeRendering
            }
        }
    }

    // `life`: the emblem's seconds. They advance with the clock above, in the
    // same step, so the emblem never asks for a frame of its own.
    readonly property real life: wall - born
    property real born: Date.now() / 1000

    readonly property int dayIndex: Math.floor((now.getTime() - now.getTimezoneOffset() * 60000 - 12 * 3600000) / 864e5)
}
