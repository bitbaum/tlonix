// What opens from the clock (plasmoids/com.tlonix.clock) at every size of
// screen, with alarms, weather and news that nobody asked for.
//   qml clock-panel.qml -- <folder for the pictures> [part/of]      (beside the widget's files)
// Whatever does not fit is written out, and it ends with 1.
import QtQuick
import QtQuick.Layouts
import QtQuick.Window
import "clock.js" as Logic
import "fits.js" as Fits
import "shared"
import "shared/words.js" as SharedWords

Window {
    id: stand
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property string out: args[0]
    visible: true
    color: "#1b2433"
    flags: Qt.FramelessWindowHint
    Brand { id: brand }

    // ── what the widget hands it; and what it is set to ──
    property QtObject bar: QtObject {
        property date now: new Date(2026, 11, 24, 21, 42)
        property rect room
        property bool expanded: true
        property QtObject here: now_
        function openApp() {}
        function goTo(session) {}
        function chooseReach() {}
    }
    property QtObject settings: QtObject {
        property bool weather: true
        property string units: ""
        property string hours: ""
        property int firstDay: -1
        property var cities: []
        property var news: []
    }

    // ── what this computer would say of itself: an ordinary one, a full one, one with nothing of it ──
    QtObject {
        id: now_
        property var sound: null
        property var light: null
        property var wifi: null
        property var bluetooth: null
        property var told: null
        property var helpers: null
        property string reach: ""
    }
    function helper(more) { return Object.assign({ agent: "claude", folder: "/home/ada/shop", session: "calm-sky", since: 1798300000, does: "", then: 0 }, more); }
    function be(what) {
        const bare = what === "bare", full = what === "alarms", screen = (name, at) => ({ name: name, at: at, set: () => {} });
        now_.sound = bare ? null : { there: true, at: 0.62, muted: what === "news", set: () => {} };
        now_.light = bare ? null : { there: true, list: full ? [screen("Built-in Screen", 1), screen("Dell Inc. U2720Q with a long name", 0.32), screen("BenQ", 0.8)] : [screen("Built-in Screen", 0.8)] };
        now_.wifi = bare ? null : { there: true, on: true, name: full ? "The network of a house with a long name" : "Home", set: () => {} };
        now_.bluetooth = bare ? null : { there: true, on: false, name: "", set: () => {} };
        now_.told = bare ? null : { there: true, quiet: what === "cities", until: new Date(Date.now() + 3600000), set: () => {}, unread: full ? 7 : 0, newest: full ? [{ who: "Ada", words: "Shall we walk along the lake, or is that too far for a day as short as this one?", at: bar.now }, { who: "A program with a long name", words: "Done", at: bar.now }] : [] };
        now_.helpers = { rows: !full ? [] : [helper({ does: "waits", then: 1798309000 }), helper({ folder: "/home/ada/a-website-with-a-name-that-goes-on-and-on", does: "works", then: 1798309500 }), helper({ agent: "codex", folder: "/", session: "" }), helper({}), helper({})], name: row => row.folder.split("/").pop() || "/" };
        now_.reach = bare ? "" : full ? "protected" : "open";
    }

    // ── what KClock, the weather and a paper would say ──
    function at(days, hours, minutes) { return new Date(2026, 11, 24 + days, hours, minutes).getTime() / 1000; }
    function alarm(more) { return Object.assign({ kind: "Alarm", path: "/Alarms/x", hours: 7, minutes: 30, daysOfWeek: 0, enabled: true, ringing: false, snoozedLength: 0, nextRingTime: at(1, 7, 30) }, more); }
    function timer(more) { return Object.assign({ kind: "Timer", path: "/Timers/x", length: 1500, elapsed: 6, seen: Date.now(), running: false, ringing: false }, more); }
    readonly property var kept: ({
        none: {},
        some: { a1: alarm({ daysOfWeek: 31 }), a2: alarm({ nextRingTime: at(3, 7, 30) }), a3: alarm({ daysOfWeek: 85, enabled: false }), a4: alarm({ snoozedLength: 300, nextRingTime: at(0, 21, 45) }),
                t1: timer({ length: 5400, running: true }), t2: timer({}) },
        ring: { a1: alarm({ ringing: true }), t1: timer({ ringing: true }) }
    })
    readonly property var sky: ({ temp: -12.4, code: 66, day: false, days: [66, 95, 1, 81, 45].map((code, i) => ({ date: new Date(2026, 11, 24 + i, 12), code: code, high: i * 7 - 10, low: i * 5 - 19 })) })
    readonly property var paper: ["A headline that is longer than any headline should be, and then goes on for a while", "A short one"].map(words => ({ words: words, at: "https://example.org/", from: "example.org", url: "https://example.org/feed" }))
    function fill(what) {
        const alarms = Shared.alarms, things = kept[what === "rings" ? "ring" : what === "alarms" ? "some" : "none"], names = kind => Object.keys(things).filter(id => id[0] === kind);
        // (Nobody keeps this computer awake for a timer that is not there.)
        alarms.holding = true;
        alarms.alarms = []; alarms.timers = [];
        alarms.things = things;
        alarms.alarms = names("a"); alarms.timers = names("t");
        alarms.there = what !== "bare";
        alarms.trouble = what === "rings" ? SharedWords.of("The clock service refused that.") : "";
        Shared.zone = what === "bare" ? "UTC" : "America/Argentina/Buenos_Aires";
        Shared.set("weather", what !== "rings");
        Shared.set("cities", what === "cities" ? ["Asia/Tokyo", "America/Mexico_City", "Europe/Berlin|München", "Asia/Ho_Chi_Minh"] : []);
        Shared.set("news", what === "news" ? ["https://example.org/feed", "https://www.a-paper-with-a-long-name.example/rss"] : []);
        Shared.feeds = { "https://example.org/feed": { items: paper, at: Date.now(), lost: false }, "https://www.a-paper-with-a-long-name.example/rss": { items: [], at: 0, lost: true } };
        Shared.weather = what === "rings" || what === "bare" ? null : sky;
        // In one round it is from two hours ago: then the page says so, and shows no hour's weather.
        Shared.weatherAt = Date.now() - (what === "cities" ? 7200000 : 0);
    }

    // ── the rounds ──
    readonly property var screens: [
        [1024, 600], [1024, 768], [1280, 800], [1366, 768], [1536, 864], [1920, 1080],
        [2560, 1440], [3440, 1440], [1080, 1920], [720, 1280], [800, 600], [800, 480], [540, 960]
    ]
    property var rounds: {
        const some = [];
        for (const size of screens) for (const what of ["alarms", "rings", "cities", "news", "nothing", "bare"]) some.push({ w: size[0], h: size[1], what: what });
        const part = String(args[1] || "1/1").split("/").map(Number);
        return some.filter((round, i) => i % part[1] === part[0] - 1);
    }
    property int at_: -1
    property int wrong: 0
    property var now: ({})
    property real soon: -1      // how high the panel was before the next picture

    // (Asked of the ground, not of the window itself: what is scrolled out of the panel is not a fault.)
    Item {
        id: ground
        anchors.fill: parent
        Rectangle { anchors.fill: place; color: brand.glass; radius: brand.radius }
        Loader { id: place; x: 8; y: 8 }
    }
    function find(from, what) {
        for (const child of from.children) { const it = what(child) ? child : find(child, what); if (it) return it; }
        return null;
    }
    function next() {
        at_ += 1;
        if (at_ >= rounds.length) { console.info("clock-panel: " + rounds.length + " rounds, " + wrong + " faults"); Qt.exit(wrong ? 1 : 0); return; }
        now = rounds[at_];
        width = now.w; height = now.h;
        bar.room = Qt.rect(0, 0, now.w, now.h - brand.px(48));
        place.source = "";
        fill(now.what);
        be("bare");
        place.setSource("Panel.qml", { bar: bar, open: ({ nothing: "month", bare: "weather", rings: "alarms" })[now.what] ?? now.what });
        const panel = place.item;
        if (!panel) { console.warn("the panel did not load"); Qt.exit(2); return; }
        panel.width = Qt.binding(() => panel.Layout.preferredWidth);
        panel.height = Qt.binding(() => panel.Layout.preferredHeight);
        // What the computer says of itself comes after the panel is open, and is measured at once.
        be(now.what);
        soon = -1;
        Qt.callLater(() => { soon = find(panel, i => i.contentY !== undefined).contentHeight; });
        // A city being looked for: several are offered.
        if (now.what === "cities") find(panel, i => i.hits !== undefined).text = "san";
        // And a day further on is chosen: its date and how far it is stand under the month.
        if (now.what === "news") find(panel, i => i.chosen !== undefined && i.go !== undefined).go(8);
        settle.restart();
    }
    // The days may be lower than a finger where the screen is low: they are looked at on their own.
    function isDay(area) { return area.isChosen !== undefined; }
    Timer {
        id: settle
        interval: 300
        onTriggered: {
            const panel = place.item, name = now.w + "x" + now.h + "-" + now.what, said = [];
            if (panel.width > bar.room.width - 16 || panel.height > bar.room.height - 16) said.push("the panel reaches over the bar: " + panel.width + "x" + panel.height);
            const day = find(panel, isDay), tall = now.h >= 1080 && brand.text === 1;
            if (day.width < 44 || day.height < (tall ? 44 : 26)) said.push("a day is " + day.width + " by " + day.height);
            // From the top to the end, a little less than a window at a time.
            const page = find(panel, i => i.contentY !== undefined), end = Math.max(0, page.contentHeight - page.height), tops = [];
            for (let y = 0; y < end; y += page.height * 0.7) tops.push(y);
            for (const y of tops.concat([end])) {
                page.contentY = y;
                for (const fault of Fits.faults(ground, { finger: 44, whole: isDay })) if (said.indexOf(fault) < 0) said.push(fault);
            }
            // Every value found its place in its sentence.
            (function read(item) {
                for (const child of item.children) {
                    if (child.visible && typeof child.text === "string" && /NaN|undefined|null|[{}]/.test(child.text)) said.push("it says: " + child.text);
                    read(child);
                }
            })(panel);
            if ((now.what === "nothing" || now.what === "alarms") && Math.abs(soon - page.contentHeight) > 1) said.push("what came late was not measured: " + soon + " and not " + page.contentHeight);
            // On an ordinary laptop, with nothing set, all of it is there without scrolling.
            if (now.what === "nothing" && now.h >= 768 && brand.text === 1 && end > 0) said.push("it has to be scrolled by " + end);
            const done = () => {
                said.forEach(s => console.warn("FAULT " + name + ": " + s));
                wrong += said.length;
                next();
            };
            const picture = (y, called, then) => { page.contentY = y; ground.grabToImage(r => { r.saveToFile(out + "/clock-" + called + ".png"); then(); }); };
            if (said.length || /^(1920x1080|1366x768|800x480|540x960)-/.test(name)) picture(0, name, () => end > 0 ? picture(end, name + "-end", done) : done());
            else done();
        }
    }
    Component.onCompleted: { Shared.join(settings); next(); }
}
