// What the clock panel works out (plasmoids/com.tlonix.clock/contents/ui/clock.js),
// tried without a desktop, and its commands against KClock's own service.
//   qml --apptype core clock.qml -- plain
//   qml --apptype core clock.qml -- say addAlarm|addTimer      prints the command
//   qml --apptype core clock.qml -- say read|remove|... <path>
//   qml --apptype core clock.qml -- answer <what the service said to read()>
import QtQml
import "clock.js" as Logic

QtObject {
    property int bad: 0
    function same(what, got, want) {
        const a = JSON.stringify(got), b = JSON.stringify(want);
        if (a !== b) { bad++; console.log("WRONG " + what + ": " + a + ", not " + b); } else console.log("ok " + what);
    }
    function refuses(what, f) { let no = false; try { f(); } catch (e) { no = true; } same(what + " is refused", no, true); }
    function plain() {
        const day = d => d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
        const dec = Logic.month(2026, 11, 1), feb = Logic.month(2027, 1, 1), sun = Logic.month(2026, 11, 0);
        same("December 2026 from Monday", [dec.length, day(dec[0]), day(dec[41])], [42, "2026-11-30", "2027-1-10"]);
        same("from Sunday", day(sun[0]), "2026-11-29");
        same("a month that starts on the first day", day(feb[0]), "2027-2-1");
        same("weeks", [new Date(2026, 11, 24), new Date(2027, 0, 1), new Date(2027, 0, 4), new Date(2026, 0, 1), new Date(2024, 11, 30)].map(Logic.week), [52, 53, 1, 1, 1]);
        same("every weather code has a word", [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99].filter(c => !Logic.sky(c)[0]), []);
        same("a clear night", [Logic.icon(0, false), Logic.icon(0, true), Logic.icon(63, false)], ["weather-clear-night", "weather-clear", "weather-showers"]);
        const w = Logic.weather('{"current":{"temperature_2m":4.6,"weather_code":3,"is_day":0},"daily":{"time":["2026-12-24"],"weather_code":[61],"temperature_2m_max":[8.5],"temperature_2m_min":[-1.4]}}');
        same("a forecast", [w.temp, w.day, day(w.days[0].date), w.days[0].high, w.days[0].low], [5, false, "2026-12-24", 9, -1]);
        same("not a forecast", [Logic.weather("<html>"), Logic.weather("{}")], [null, null]);
        same("repeats", [0, 31, 96, 127, 5].map(Logic.repeats), ["Once", "Weekdays", "Weekends", "Every day", "Mon, Wed"]);
        same("time left", [59, 1494, 3661, -3].map(Logic.left), ["0:59", "24:54", "1:01:01", "0:00"]);
        refuses("an alarm at 24:00", () => Logic.addAlarm(24, 0, 0));
        refuses("words for a number", () => Logic.addTimer("5; reboot"));
        refuses("a path that is not the service's", () => Logic.remove("/Alarms/x; reboot"));
        same("sources", ["example.org/feed", "https://a.example/rss?x=1", "http://a.example/", "file:///etc/passwd", "a b"].map(Logic.source), ["https://example.org/feed", "https://a.example/rss?x=1", "", "", ""]);
        const rss = '<rss><channel><title>Paper</title><item><title><![CDATA[One &amp; two]]></title><link>https://a.example/1</link></item><item><title>Bad</title><link>javascript:x</link></item><item><title>Three</title><link>https://a.example/3</link></item></channel></rss>';
        same("RSS", Logic.headlines(rss, "a", 4).map(n => [n.words, n.at]), [["One & two", "https://a.example/1"], ["Three", "https://a.example/3"]]);
        same("Atom", Logic.headlines('<feed><entry><title type="html">Hi &lt;b&gt;</title><link rel="alternate" href="https://b.example/2"/></entry></feed>', "b", 4).map(n => [n.words, n.at]), [["Hi <b>", "https://b.example/2"]]);
    }
    Component.onCompleted: {
        const a = Qt.application.arguments, i = a.indexOf("--"), [mode, x, y] = a.slice(i + 1);
        if (mode === "plain") plain();
        else if (mode === "say") console.log("SAY " + ({
            addAlarm: () => Logic.addAlarm(7, 30, 31), addTimer: () => Logic.addTimer(25), list: () => Logic.LIST,
            read: () => Logic.read(y), remove: () => Logic.remove(y), pause: () => Logic.pauseTimer(y), off: () => Logic.setAlarm(y, false),
        })[x]());
        else if (mode === "answer") {
            const v = Logic.values(x);
            v.seen = 1000000;
            console.log("GOT " + (v.length ? "timer of " + v.length + " running " + v.running + " left " + Math.round(Logic.remains(v, 1000000)) : "alarm " + v.hours + ":" + v.minutes + " on " + v.enabled + " " + Logic.repeats(v.daysOfWeek)));
        }
        Qt.exit(bad ? 1 : 0);
    }
}
