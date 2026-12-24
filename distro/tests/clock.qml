// What the clock panel works out (plasmoids/com.tlonix.clock/contents/ui/clock.js),
// tried without a desktop:  qml --apptype core clock.qml
// Where the clocks change at midnight:  TZ=Africa/Cairo qml … clock.qml -- midnight
import QtQml
import "clock.js" as Logic
import "places.js" as Places
import "zones.js" as Zones

QtObject {
    property int bad: 0
    function same(what, got, want) {
        const a = JSON.stringify(got), b = JSON.stringify(want);
        if (a !== b) { bad++; console.log("WRONG " + what + ": " + a + ", not " + b); } else console.log("ok " + what);
    }
    readonly property var day: d => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()

    function days() {
        const say = what => what[0].replace(/\{(\w+)\}/g, (all, name) => name in what[1] ? what[1][name] : all);
        const dec = Logic.month(2026, 11, 1), feb = Logic.month(2027, 1, 1), sun = Logic.month(2026, 11, 0);
        same("December 2026 from Monday", [dec.length, day(dec[0]), day(dec[41])], [42, "2026-11-30", "2027-1-10"]);
        same("from Sunday", day(sun[0]), "2026-11-29");
        same("a month that starts on the first day", day(feb[0]), "2027-2-1");
        same("weeks", [new Date(2026, 11, 24), new Date(2027, 0, 1), new Date(2027, 0, 4), new Date(2026, 0, 1), new Date(2024, 11, 30)].map(Logic.week), [52, 53, 1, 1, 1]);
        const d = new Date(2026, 11, 24, 23, 59);
        same("how far away", [new Date(2026, 11, 25, 0, 1), new Date(2027, 0, 1, 12), new Date(2026, 11, 23), d].concat([new Date(2026, 11, 20)]).map(to => say(Logic.awayWords(Logic.away(d, to)))), ["{date}, tomorrow", "{date}, in 8 days", "{date}, yesterday", "{date}", "{date}, 4 days ago"]);
    }
    // Egypt's clocks go from 24:00 to 1:00 on 24 April 2026: that day has no midnight.
    function midnight() {
        const april = Logic.month(2026, 3, 1).map(day), wanted = [];
        for (let i = 0; i < 42; i++) { const u = new Date(Date.UTC(2026, 2, 30 + i)); wanted.push(u.getUTCFullYear() + "-" + (u.getUTCMonth() + 1) + "-" + u.getUTCDate()); }
        same("every day once, though one has no midnight", april, wanted);
    }
    function weather() {
        same("every weather code has a word", [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99].filter(c => !Logic.sky(c)[0]), []);
        same("a clear night", [Logic.icon(0, false), Logic.icon(0, true), Logic.icon(63, false)], ["weather-clear-night", "weather-clear", "weather-showers"]);
        const w = Logic.weather('{"current":{"temperature_2m":4.6,"weather_code":3,"is_day":0},"daily":{"time":["2026-12-24"],"weather_code":[61],"temperature_2m_max":[8.5],"temperature_2m_min":[-1.4]}}');
        same("a forecast", [w.temp, w.day, day(w.days[0].date), w.days[0].high, w.days[0].low], [4.6, false, "2026-12-24", 8.5, -1.4]);
        same("not a forecast", [Logic.weather("<html>"), Logic.weather("{}")], [null, null]);
        same("degrees", [Logic.degrees(4.6, false), Logic.degrees(4.6, true), Logic.degrees(-1.4, false), Logic.degrees(-40, true), Object.is(Logic.degrees(-0.4, false), 0)], [5, 40, -1, -40, true]);
        same("Fahrenheit is for the United States", [["", "America/New_York", true], ["", "America/Indiana/Knox", true], ["", "Pacific/Honolulu", true], ["", "Europe/Zurich", true], ["", "America/Toronto", true], ["", "America/Chicago", false], ["f", "Europe/Zurich", false], ["c", "America/Denver", true]].map(a => Logic.fahrenheit(a[0], a[1], a[2])), [true, true, true, false, false, false, true, false]);
    }
    function rings() {
        const now = new Date(2026, 11, 24, 22, 0), at = (d, h) => new Date(2026, 11, d, h).getTime() / 1000;
        same("when it rings", [
            { daysOfWeek: 31, enabled: true }, { daysOfWeek: 96, enabled: true }, { daysOfWeek: 127, enabled: false }, { daysOfWeek: 5, enabled: true },
            { daysOfWeek: 0, enabled: false, nextRingTime: 0 }, { daysOfWeek: 0, enabled: true, nextRingTime: at(24, 23) }, { daysOfWeek: 0, enabled: true, nextRingTime: at(25, 7) }].map(a => Logic.repeats(a, now)),
            [["Weekdays", {}], ["Weekends", {}], ["Every day", {}], ["{days}", { days: [1, 3] }], ["Once", {}], ["Once, today", { n: 0 }], ["Once, tomorrow", { n: 1 }]]);
        same("on some days, Sunday last", Logic.repeats({ daysOfWeek: 65, enabled: true }, now)[1].days, [1, 0]);
        same("times as people write them", ["7:30", "7", "19.30", "7 pm", "12 am", "12:15 p.m.", "7h45", "0730", "1945", "24:00", "7:60", "13 pm", "soon", ""].map(Logic.hour),
            [[7, 30], [7, 0], [19, 30], [19, 0], [0, 0], [12, 15], [7, 45], [7, 30], [19, 45], null, null, null, null, null]);
        same("and as they write them in German, French, Spanish and Portuguese", ["7 Uhr", "7 Uhr 30", "7.30 Uhr", "7:30 Uhr", "19h", "19 h", "7 h 30", "7h30", "7:30 p. m.", "7:30\u00a0a.\u00a0m.", "7 Uhr früh", "h", "25 Uhr", "7 h 3"].map(Logic.hour),
            [[7, 0], [7, 30], [7, 30], [7, 30], [19, 0], [19, 0], [7, 30], [7, 30], [19, 30], [7, 30], null, null, null, null]);
        same("time left", [59, 1494, 3661, -3].map(Logic.left), ["0:59", "24:54", "1:01:01", "0:00"]);
        same("a timer's name", [45, 300, 1500, 3600, 5400].map(Logic.long), [["{n} s", { n: 45 }], ["{n} min", { n: 5 }], ["{n} min", { n: 25 }], ["{n} h", { n: 1 }], ["{n} min", { n: 90 }]]);
        same("the names under a path", Logic.below('<node><interface name="x"/><node name="ee5662b1065a424094a61e16b5b481b8"/><node name="x; reboot"/></node>'), ["ee5662b1065a424094a61e16b5b481b8"]);
        same("a name with its braces", Logic.braced("ee5662b1065a424094a61e16b5b481b8"), "{ee5662b1-065a-4240-94a6-1e16b5b481b8}");
        same("values out of their wrappers", Logic.plain({ hours: { value: 7 }, enabled: true, name: { value: "" } }), { hours: 7, enabled: true, name: "" });
    }
    function cities() {
        const zones = Object.keys(Zones.ZONES), find = (w, have) => Logic.find(w, zones, Places.MORE, have || []);
        same("a city of its own zone", find("Tokyo")[0], "Asia/Tokyo");
        same("Munich has none of its own", [find("munich")[0], find("MÜNCHEN")[0], find("munchen")[0]], ["Europe/Berlin|Munich", "Europe/Berlin|München", "Europe/Berlin|München"]);
        same("two words, or the second one", [find("san fran")[0], find("francisco")[0], find("sao pau")[0], find("new y")[0]], ["America/Los_Angeles|San Francisco", "America/Los_Angeles|San Francisco", "America/Sao_Paulo", "America/New_York"]);
        same("the others that begin so", find("san").length, 4);
        same("one that is there is not offered again", find("tokyo", ["Asia/Tokyo"]), []);
        const german = z => ({ "Europe/Vienna": "Wien", "America/Mexico_City": "Mexiko-Stadt" })[z] || Logic.cityOf(z), named = (w, have) => Logic.find(w, zones, Places.MORE, have || [], german);
        same("by the name the person's language has, and by the zone's", [named("wien")[0], named("vienna")[0], named("wien").length], ["Europe/Vienna", "Europe/Vienna", 1]);
        same("a city with two names is offered once", named("mexi").filter(c => c === "America/Mexico_City").length, 1);
        same("nor again when it is there", [named("wien", ["Europe/Vienna"]), named("vienna", ["Europe/Vienna|Wien"])], [[], []]);
        same("nothing", [find("x"), find("qqq")], [[], []]);
        same("its name", ["Asia/Ho_Chi_Minh", "Europe/Berlin|München"].map(c => [Logic.zoneOf(c), Logic.cityOf(c)]), [["Asia/Ho_Chi_Minh", "Ho Chi Minh"], ["Europe/Berlin", "München"]]);
        same("every other name leads to a zone that exists", Object.keys(Places.MORE).filter(z => !(z in Zones.ZONES)), []);
    }
    function news() {
        same("addresses", ["example.org/feed", "https://a.example/rss?x=1", "http://a.example/", "feed:https://a.example/", "file:///etc/passwd", "a b", "javascript:x"].map(Logic.source), ["https://example.org/feed", "https://a.example/rss?x=1", "https://a.example/", "https://a.example/", "", "", ""]);
        const said = (xml, n) => (Logic.headlines(xml, "https://www.p.example/feed", n || 4) || [null]).map(x => x && [x.words, x.at]);
        same("RSS", said('<rss version="2.0"><channel><title>Paper</title><item><title><![CDATA[One &amp; two]]></title><link>https://a.example/1</link></item><item><title>Bad</title><link>javascript:x</link></item><item><title>Three</title><link>https://a.example/3</link></item></channel></rss>'), [["One & two", "https://a.example/1"], ["Three", "https://a.example/3"]]);
        same("signs by name and by number, packed twice", said("<rss><item><title>Zo&amp;euml; &#8217;til caf&#xE9;&amp;#8230; &nope; 5 &lt; 6</title><link>https://a.example/1</link></item></rss>"), [["Zoë ’til café… &nope; 5 < 6", "https://a.example/1"]]);
        same("tags inside a title go", said('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">Hi &lt;b&gt;there&lt;/b&gt;</title><link href="https://b.example/2"/></entry></feed>'), [["Hi there", "https://b.example/2"]]);
        same("Atom: the page, not the comments", said('<feed><entry><title>A</title><link rel="replies" href="https://b.example/c"/><link rel="alternate" type="text/html" href="https://b.example/a"/></entry></feed>'), [["A", "https://b.example/a"]]);
        same("a lasting address where there is no link", said("<rss><item><title>A</title><guid>https://b.example/9</guid></item><item><title>B</title><guid isPermaLink='false'>https://b.example/10</guid></item></rss>"), [["A", "https://b.example/9"]]);
        same("whose it is", Logic.headlines("<rss><item><title>A</title><link>https://x.example/1</link></item></rss>", "https://www.p.example/feed", 4)[0].from, "p.example");
        same("a page is no feed", [Logic.headlines("<!doctype html><html><head>", "https://p.example/", 4), Logic.headlines("", "https://p.example/", 4)], [null, null]);
        same("an empty feed is one", Logic.headlines("<rss><channel></channel></rss>", "https://p.example/", 4), []);
        same("the page says where its feed is", ['<link rel="alternate" type="application/rss+xml" title="N" href="/rss/all.xml">', "<link href='https://f.example/atom' type='application/atom+xml'>", '<link rel="alternate" type="application/rss+xml" href="http://p.example/feed">', '<link rel="stylesheet" href="x.css">'].map(l => Logic.feedOf("<html><head>" + l, "https://p.example/en/home")), ["https://p.example/rss/all.xml", "https://f.example/atom", "https://p.example/feed", ""]);
        same("eight lines, shared", Logic.share([[1, 2, 3, 4, 5, 6, 7, 8], ["a"], ["x", "y", "z"]], 8), [1, 2, 3, 4, "a", "x", "y", "z"]);
        // Made to hang what reads them: each must be over in the blink of an eye.
        const much = (t, n) => { let s = t; while (s.length < n) s += s; return s; };
        const began = Date.now();
        const nasty = ["<rss>" + much("<item ", 2000000), "<rss><item><title>" + much("<a", 2000000), "<rss><item>" + much("<link ", 2000000) + "</item>", "<rss><item><title>" + much("&", 1000000) + "</title>" + much("<link><", 1000000) + "</item></rss>", "<feed>" + much("<entry><entry>", 2000000), "<rss>" + much("<item><title>x</title></item>", 2000000)];
        for (const n of nasty) Logic.headlines(n, "https://p.example/", 8);
        for (const n of ["<link type=", "<link type='text/css'>"]) Logic.feedOf(much(n, 2000000), "https://p.example/");
        const took = Date.now() - began;
        console.log("feeds made to hang: " + took + " ms");
        same("feeds made to hang do not", took < 1000, true);
    }
    Component.onCompleted: {
        if (Qt.application.arguments.indexOf("midnight") > 0) midnight();
        else { days(); weather(); rings(); cities(); news(); }
        Qt.exit(bad ? 1 : 0);
    }
}
