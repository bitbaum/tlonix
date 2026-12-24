// What the clock panel works out, with nothing drawn: tried on its own by
// distro/tests/clock.qml.
.pragma library

/** Six weeks around a month, from the first day of the week here (0: Sunday). */
function month(year, m, first) {
    const lead = (new Date(year, m, 1).getDay() - first + 7) % 7, out = [];
    for (let i = 0; i < 42; i++) out.push(new Date(year, m, 1 - lead + i));
    return out;
}
function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

/** ISO 8601: the week that holds this day's Thursday. */
function week(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

function sky(code) {
    if (code === 0) return ["Clear", "weather-clear"];
    if (code === 1) return ["Mostly clear", "weather-few-clouds"];
    if (code === 2) return ["Some clouds", "weather-clouds"];
    if (code === 3) return ["Overcast", "weather-many-clouds"];
    if (code === 45 || code === 48) return ["Fog", "weather-fog"];
    if (code === 56 || code === 57 || code === 66 || code === 67) return ["Freezing rain", "weather-freezing-rain"];
    if (code >= 51 && code <= 55) return ["Drizzle", "weather-showers-scattered"];
    if (code >= 61 && code <= 65) return ["Rain", "weather-showers"];
    if (code >= 80 && code <= 82) return ["Showers", "weather-showers"];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["Snow", "weather-snow"];
    if (code >= 95) return ["Thunderstorm", "weather-storm"];
    return ["", "weather-none-available"];
}
/** Some of these have a night of their own; the others look the same in the dark. */
function icon(code, day) {
    const name = sky(code)[1];
    return !day && ["weather-clear", "weather-few-clouds", "weather-clouds"].indexOf(name) >= 0 ? name + "-night" : name;
}
/** The forecast's answer, or null where it is not one. */
function weather(text) {
    try {
        const o = JSON.parse(text), c = o.current, d = o.daily;
        if (typeof c.temperature_2m !== "number") return null;
        return { temp: Math.round(c.temperature_2m), code: c.weather_code, day: c.is_day === 1,
                 days: d.time.map((t, i) => ({ date: new Date(t + "T12:00"), code: d.weather_code[i], high: Math.round(d.temperature_2m_max[i]), low: Math.round(d.temperature_2m_min[i]) })) };
    } catch (e) { return null; }
}

// The clock service (KClock's), asked over the session bus. Every command is
// put together here from numbers and from names the service itself gave.
const BUS = "busctl --user --json=short ";
const SERVICE = "org.kde.kclockd ";
function id(path) { const m = /^\/(Alarms|Timers)\/([0-9a-f]{32})$/.exec(path); return m ? m : null; }
function whole(n, low, high) { n = Math.round(Number(n)); if (!(n >= low && n <= high)) throw new Error("out of range"); return n; }
/** The name as the service keeps it. Without the braces it does nothing, and says nothing. */
function dashed(u) { return u.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "'{$1-$2-$3-$4-$5}'"); }

const LIST = "busctl --user tree " + SERVICE + "--list";
function read(path) {
    const m = id(path);
    if (!m) throw new Error("no such object");
    const all = BUS + "call " + SERVICE + path + " org.freedesktop.DBus.Properties GetAll s org.kde.kclock.";
    // A timer's own "timeCompleted" is when it was started; how long it has run is asked for by name.
    return m[1] === "Alarms" ? all + "Alarm" : all + "Timer && " + BUS + "call " + SERVICE + path + " org.kde.kclock.Timer elapsed";
}
/** days: bit 0 is Monday; 0 rings once. */
function addAlarm(hours, minutes, days) {
    return BUS + "call " + SERVICE + "/Alarms org.kde.kclock.AlarmModel addAlarm siiisii '' " + whole(hours, 0, 23) + " " + whole(minutes, 0, 59) + " " + whole(days, 0, 127) + " '' 5 5";
}
function addTimer(minutes) {
    return BUS + "call " + SERVICE + "/Timers org.kde.kclock.TimerModel addTimer isbsb " + whole(minutes, 1, 1439) * 60 + " '' false '' true";
}
function remove(path) {
    const m = id(path);
    if (!m) throw new Error("no such object");
    return BUS + "call " + SERVICE + "/" + m[1] + " org.kde.kclock." + (m[1] === "Alarms" ? "AlarmModel removeAlarm" : "TimerModel removeTimer") + " s " + dashed(m[2]);
}
function setAlarm(path, on) {
    const m = id(path);
    if (!m || m[1] !== "Alarms") throw new Error("no such alarm");
    return BUS + "set-property " + SERVICE + path + " org.kde.kclock.Alarm enabled b " + (on ? "true" : "false");
}
/** Runs it, or stops it. The service forgets how far a stopped timer was (it
 * quits when nothing runs), so the panel offers this only to start one. */
function turnTimer(path) {
    const m = id(path);
    if (!m || m[1] !== "Timers") throw new Error("no such timer");
    return BUS + "call " + SERVICE + path + " org.kde.kclock.Timer toggleRunning";
}
/** The answer to read(), as plain values; a timer's has the seconds it ran in `elapsed`. */
function values(text) {
    try {
        const lines = String(text).trim().split("\n"), all = JSON.parse(lines[0]).data[0], out = {};
        for (const k in all) out[k] = all[k].data;
        if (lines.length > 1) out.elapsed = JSON.parse(lines[1]).data[0];
        return out;
    } catch (e) { return null; }
}
function remains(timer, now) { return timer.length - timer.elapsed - (timer.running ? (now - timer.seen) / 1000 : 0); }
function paths(text) { return String(text).split("\n").map(l => l.trim()).filter(l => id(l)); }

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function repeats(days) {
    if (days === 0) return "Once";
    if (days === 127) return "Every day";
    if (days === 31) return "Weekdays";
    if (days === 96) return "Weekends";
    return DAYS.filter((d, i) => days & (1 << i)).join(", ");
}
function two(n) { return (n < 10 ? "0" : "") + n; }
function left(seconds) {
    const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600);
    return (h ? h + ":" + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + two(s % 60);
}

// ── news: only from addresses the person gave ───────────────────────────────
function source(text) {
    const t = String(text).trim(), url = /^https?:\/\//i.test(t) ? t : "https://" + t;
    return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/[^\s"'<>\\]*)?$/i.test(url) ? url : "";
}
function plain(t) {
    return String(t).replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
/** RSS or Atom: the newest few, as words and an https address. */
function headlines(xml, from, most) {
    const out = [], entry = /<(item|entry)[\s>]([\s\S]*?)<\/\1>/g;
    let m;
    while ((m = entry.exec(xml)) && out.length < most) {
        const title = /<title[^>]*>([\s\S]*?)<\/title>/.exec(m[2]);
        const link = /<link[^>]*>\s*(?:<!\[CDATA\[)?\s*(https?:[^<\]\s]+)/.exec(m[2]) || /<link[^>]*href=["'](https?:[^"']+)/.exec(m[2]);
        const words = title ? plain(title[1].replace(/<!\[CDATA\[|\]\]>/g, "")) : "";
        const at = link ? plain(link[1]) : "";
        if (words && /^https?:\/\/[^\s]+$/.test(at)) out.push({ words: words.slice(0, 200), at: at, from: from });
    }
    return out;
}
function host(url) { return (/^https?:\/\/(?:www\.)?([^/:]+)/.exec(url) || ["", ""])[1]; }
