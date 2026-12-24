// The time in the bar, and behind it the month, the weather, alarms, timers
// and other cities. Only the time runs while the panel is closed. An alarm is
// kept and rung by KClock's own service, so it rings with the bar gone too.
import QtQuick
import QtQuick.Layouts
import org.kde.plasma.clock as PlasmaClock
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasma5support as P5Support
import org.kde.plasma.plasmoid
import "clock.js" as Logic
import "zones.js" as Zones

PlasmoidItem {
    id: root

    readonly property date now: here.dateTime
    readonly property string zone: here.timeZone
    PlasmaClock.Clock { id: here }

    // ── the place: this machine's configuration, else the time zone's city ──
    readonly property var given: @given@ ? [@latitude@, @longitude@] : null
    readonly property var place: given || Zones.ZONES[zone] || null

    // ── the weather: asked only while the panel is open ─────────────────────
    readonly property bool wantsWeather: Plasmoid.configuration.weather
    readonly property bool imperial: Qt.locale().measurementSystem === Locale.ImperialUSSystem
    property var weather: null
    property string weatherSays: ""
    property real asked: 0
    function askWeather() {
        if (!wantsWeather || !place || Date.now() - asked < 15 * 60000) return;
        asked = Date.now();
        const x = new XMLHttpRequest();
        x.onreadystatechange = () => {
            if (x.readyState !== XMLHttpRequest.DONE) return;
            const got = x.status === 200 ? Logic.weather(x.responseText) : null;
            if (got) { weather = got; weatherSays = ""; }
            else { asked = 0; if (!weather) weatherSays = "The weather did not answer."; }
        };
        x.open("GET", "https://api.open-meteo.com/v1/forecast?latitude=" + place[0].toFixed(1) + "&longitude=" + place[1].toFixed(1)
            + "&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&timezone=auto"
            + (imperial ? "&temperature_unit=fahrenheit" : ""));
        x.send();
    }
    onPlaceChanged: { weather = null; asked = 0; if (expanded) askWeather(); }
    function setWeather(on) { Plasmoid.configuration.weather = on; weather = null; asked = 0; askWeather(); }

    // ── alarms and timers ───────────────────────────────────────────────────
    property bool canRing: false
    property var alarms: []
    property var timers: []
    property string trouble: ""
    P5Support.DataSource {
        id: shell
        engine: "executable"
        property var then: ({})
        onNewData: (source, data) => {
            disconnectSource(source);
            const f = then[source];
            delete then[source];
            if (f) f(data["exit code"] === 0, String(data.stdout));
        }
        function run(command, f) { then[command] = f; connectSource(command); }
    }
    Component.onCompleted: shell.run("command -v kclock", ok => canRing = ok)
    function refresh() {
        if (!canRing) return;
        shell.run(Logic.LIST, (ok, text) => {
            if (!ok) { trouble = "The clock service does not answer."; return; }
            trouble = "";
            const there = Logic.paths(text), a = [], t = [];
            let waits = there.length;
            const done = () => {
                alarms = a.sort((x, y) => x.hours * 60 + x.minutes - y.hours * 60 - y.minutes);
                timers = t;
            };
            if (!waits) done();
            for (const path of there)
                shell.run(Logic.read(path), (ok, text) => {
                    const v = ok ? Logic.values(text) : null;
                    if (v) { v.path = path; v.seen = Date.now(); (path.startsWith("/Alarms") ? a : t).push(v); }
                    if (--waits === 0) done();
                });
        });
    }
    function tell(command) { shell.run(command, ok => { if (!ok) trouble = "That did not work."; refresh(); }); }

    // ── news: nobody's until the person names a source ──────────────────────
    readonly property var sources: Plasmoid.configuration.news.filter(s => s.length > 0)
    property var news: []
    property real newsAsked: 0
    function askNews() {
        if (!sources.length || Date.now() - newsAsked < 30 * 60000) return;
        newsAsked = Date.now();
        const by = {};
        for (const url of sources) {
            const x = new XMLHttpRequest();
            x.onreadystatechange = () => {
                if (x.readyState !== XMLHttpRequest.DONE) return;
                by[url] = x.status === 200 ? Logic.headlines(x.responseText, Logic.host(url), 4) : [];
                news = sources.flatMap(s => by[s] || []);
            };
            x.open("GET", url);
            x.send();
        }
    }
    function addSource(text) {
        const url = Logic.source(text);
        if (!url || sources.indexOf(url) >= 0) return false;
        Plasmoid.configuration.news = sources.concat([url]);
        newsAsked = 0;
        askNews();
        return true;
    }
    function dropSource(url) {
        Plasmoid.configuration.news = sources.filter(s => s !== url);
        news = news.filter(n => n.from !== Logic.host(url));
    }

    // ── other cities ────────────────────────────────────────────────────────
    readonly property var cities: Plasmoid.configuration.cities.filter(c => c.length > 0)
    function findCities(words) {
        const q = words.trim().toLowerCase().replace(/ /g, "_");
        if (q.length < 2) return [];
        return Object.keys(Zones.ZONES).filter(z => z.toLowerCase().split("/").pop().startsWith(q) && cities.indexOf(z) < 0).slice(0, 4);
    }
    function addCity(z) { if (z in Zones.ZONES && cities.length < 6) Plasmoid.configuration.cities = cities.concat([z]); }
    function dropCity(z) { Plasmoid.configuration.cities = cities.filter(c => c !== z); }

    onExpandedChanged: if (root.expanded) { askWeather(); askNews(); refresh(); }

    Plasmoid.icon: "preferences-system-time"
    Plasmoid.title: "Clock"
    toolTipMainText: now.toLocaleDateString(Qt.locale(), Locale.LongFormat)
    toolTipSubText: zone.replace(/_/g, " ")

    Brand { id: brand }

    preferredRepresentation: compactRepresentation
    compactRepresentation: MouseArea {
        id: face
        readonly property bool tall: height >= 36
        Layout.minimumWidth: lines.implicitWidth + 20
        Layout.preferredWidth: Layout.minimumWidth
        Layout.maximumWidth: Layout.minimumWidth
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        Accessible.role: Accessible.Button
        Accessible.name: "Clock: " + time.text + ", " + date.text
        Accessible.onPressAction: root.expanded = !root.expanded
        onClicked: root.expanded = !root.expanded
        Grid {
            id: lines
            anchors.centerIn: parent
            columns: face.tall ? 1 : 2
            spacing: face.tall ? 0 : 8
            horizontalItemAlignment: Grid.AlignHCenter
            verticalItemAlignment: Grid.AlignVCenter
            Text {
                id: time
                text: root.now.toLocaleTimeString(Qt.locale(), Locale.ShortFormat)
                color: brand.ink
                font.family: brand.sans
                font.pixelSize: 14
                font.features: ({ "tnum": 1 })
            }
            Text {
                id: date
                text: root.now.toLocaleDateString(Qt.locale(), Locale.ShortFormat)
                color: face.containsMouse || root.expanded ? brand.ink : brand.inkSoft
                font.family: brand.sans
                font.pixelSize: 11
                font.features: ({ "tnum": 1 })
            }
        }
    }

    fullRepresentation: Panel { bar: root }

    Plasmoid.contextualActions: [
        PlasmaCore.Action {
            text: "Open the clock app"
            icon.name: "org.kde.kclock"
            visible: root.canRing
            onTriggered: shell.run("systemd-run --user --collect --quiet kclock", null)
        }
    ]
    function openApp() { shell.run("systemd-run --user --collect --quiet kclock", null); expanded = false; }
}
