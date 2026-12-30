// What all clocks on this computer share, however many bars there are: their
// settings, the weather and the news (asked for once), the alarms.
pragma Singleton
import QtQml
import "../clock.js" as Logic
import "../places.js" as Places
import "../zones.js" as Zones
import "words.js" as Words

QtObject {
    id: shared

    // ── settings: Plasma keeps them with each clock; here they are one ──────
    readonly property var keys: ["weather", "units", "hours", "firstDay", "cities", "news"]
    property var kept: []       // every clock's Plasmoid.configuration
    readonly property var mine: kept.length ? kept[0] : null
    function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
    function join(configuration) {
        if (mine) for (const k of keys) if (!same(configuration[k], mine[k])) configuration[k] = mine[k];
        kept = kept.concat([configuration]);
    }
    function leave(configuration) { kept = kept.filter(c => c !== configuration); }
    function set(key, value) { for (const c of kept) if (!same(c[key], value)) c[key] = value; }

    // ── time as the region writes it, unless somebody said otherwise ────────
    readonly property string hours: mine ? mine.hours : ""
    readonly property bool twentyFour: hours ? hours === "24" : !/a/i.test(Qt.locale().timeFormat(Locale.ShortFormat))
    readonly property int first: mine && mine.firstDay >= 0 ? mine.firstDay % 7 : Qt.locale().firstDayOfWeek % 7
    function time(d) { return d.toLocaleTimeString(Qt.locale(), hours === "24" ? "HH:mm" : hours === "12" ? "h:mm AP" : Qt.locale().timeFormat(Locale.ShortFormat)); }

    // ── the place: this machine's configuration, else the time zone's city ──
    property string zone: ""
    readonly property var given: @given@ ? [@latitude@, @longitude@] : null
    readonly property var place: given || Zones.ZONES[zone] || null
    readonly property string placeName: given ? "" : cityOf(zone)     // empty: it was given as numbers

    // ── asking the network: once, for at most twenty seconds, for a text ────
    property var waiting: []
    readonly property QtObject late: Timer {
        interval: 2000
        repeat: true
        running: shared.waiting.length > 0
        onTriggered: { for (const w of shared.waiting) if (Date.now() > w.until) w.stop(); }
    }
    function fetch(url, then) {
        const x = new XMLHttpRequest(), w = { until: Date.now() + 20000 };
        let over = false, looked = 0;
        const end = text => {
            if (over) return;
            over = true;
            waiting = waiting.filter(o => o !== w);
            then(text, x.responseURL || url);
        };
        w.stop = () => { end(null); x.abort(); };
        x.onreadystatechange = () => {
            if (over) return;
            if (x.readyState === XMLHttpRequest.HEADERS_RECEIVED && Number(x.getResponseHeader("content-length")) > Logic.LARGEST) w.stop();
            else if (x.readyState === XMLHttpRequest.LOADING && Date.now() - looked > 500) { looked = Date.now(); if (x.responseText.length > Logic.LARGEST) w.stop(); }
            else if (x.readyState === XMLHttpRequest.DONE) end(x.status === 200 ? x.responseText : null);
        };
        x.open("GET", url);
        // Qt would send the languages of this computer along.
        x.setRequestHeader("Accept-Language", "*");
        waiting = waiting.concat([w]);
        x.send();
    }

    // ── the weather: asked only while a panel is open ───────────────────────
    property bool open: false
    readonly property bool wantsWeather: mine ? mine.weather : false
    readonly property bool fahrenheit: Logic.fahrenheit(mine ? mine.units : "", zone, Qt.locale().measurementSystem === Locale.ImperialUSSystem)
    property var weather: null
    property real weatherAt: 0
    property string weatherSays: ""
    property int question: 0
    function askWeather() {
        const age = Date.now() - weatherAt;
        if (!wantsWeather || !place || age < 15 * 60000) return;
        if (age > 3 * 3600000) weather = null;      // that was another weather
        const mine = ++question;
        fetch("https://api.open-meteo.com/v1/forecast?latitude=" + place[0].toFixed(1) + "&longitude=" + place[1].toFixed(1)
              + "&current=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=5&timezone=auto", text => {
            if (mine !== question) return;          // switched off, or elsewhere, meanwhile
            const got = text === null ? null : Logic.weather(text);
            if (got) { weather = got; weatherAt = Date.now(); weatherSays = ""; }
            else weatherSays = Words.t("The weather did not answer.");
        });
    }
    function freshWeather() { question++; weather = null; weatherAt = 0; weatherSays = ""; if (open) askWeather(); }
    onPlaceChanged: freshWeather()
    onWantsWeatherChanged: freshWeather()

    // ── news: nobody's until the person names a source ──────────────────────
    readonly property var sources: mine ? Array.from(mine.news).filter(s => s.length > 0) : []
    property var feeds: ({})    // by address: { items, at, lost }
    readonly property var news: Logic.share(sources.map(s => feeds[s] ? feeds[s].items : []), Logic.MOST)
    readonly property string newsSays: { const lost = sources.filter(s => feeds[s] && feeds[s].lost).map(Logic.host); return lost.length ? Words.t("{names} did not answer.", { names: lost.join(", "), n: lost.length }) : ""; }
    function askNews() {
        if (!sources.length) return;
        for (const url of sources) {
            if (feeds[url] && Date.now() - feeds[url].at < 30 * 60000) continue;
            fetch(url, text => heard(url, text === null ? null : Logic.headlines(text, url, Logic.MOST)));
        }
    }
    /** What was there stays when a source does not answer; it is asked again next time. */
    function heard(url, items) {
        if (sources.indexOf(url) < 0) return;
        const had = feeds[url];
        feeds = Object.assign({}, feeds, { [url]: items ? { items: items, at: Date.now(), lost: false } : { items: had ? had.items : [], at: 0, lost: true } });
    }
    /** Taken only if it answers as a feed; a paper's own address leads to its feed.
     * `done` gets what is wrong, or nothing. */
    function addSource(text, done) {
        const url = Logic.source(text);
        if (!url) done(Words.t("That is not a web address."));
        else if (sources.length >= 8) done(Words.t("Eight sources are the most."));
        else tryFeed(url, true, done);
    }
    function tryFeed(url, page, done) {
        if (sources.indexOf(url) >= 0) return done("");
        fetch(url, (text, from) => {
            if (text === null) return done(Words.t("{name} does not answer.", { name: Logic.host(url) }));
            const items = Logic.headlines(text, url, Logic.MOST), to = items || !page ? "" : Logic.feedOf(text, from);
            if (to) return tryFeed(to, false, done);
            if (!items) return done(Words.t("{name} names no feed. If you know its feed’s own address, give that.", { name: Logic.host(url) }));
            set("news", sources.concat([url]));
            heard(url, items);
            done("");
        });
    }
    function dropSource(url) { set("news", sources.filter(s => s !== url)); }

    // ── other cities ────────────────────────────────────────────────────────
    // "Wien" for Europe/Vienna: the names Plasma's own clock has (ICU's), in
    // the system's language. That part of Plasma is its own business and may
    // move; then a city is called what its time zone is called.
    readonly property var plasma: {
        try { return Qt.createQmlObject("import QtQml; import org.kde.plasma.private.digitalclock; QtObject { function city(zone) { return TimeZonesI18n.i18nCity(zone); } }", shared, "cities"); }
        catch (e) { return null; }
    }
    property var called: ({})   // asked once each: a search goes through all of them
    function cityOf(city) {
        if (!(city in called)) {
            const said = plasma && city.indexOf("|") < 0 && city.indexOf("/") > 0 ? plasma.city(city) : "";
            called[city] = said && said.indexOf("/") < 0 ? said : Logic.cityOf(city);
        }
        return called[city];
    }
    readonly property var cities: mine ? Array.from(mine.cities).filter(c => Logic.zoneOf(c) in Zones.ZONES) : []
    function findCities(words) { return Logic.find(words, Object.keys(Zones.ZONES), Places.MORE, cities, cityOf); }
    function addCity(city) { if (cities.length < 6) set("cities", cities.concat([city])); }
    function dropCity(city) { set("cities", cities.filter(c => c !== city)); }

    readonly property Alarms alarms: Alarms { zone: shared.zone }

    function opened() { askWeather(); askNews(); alarms.look(); }
}
