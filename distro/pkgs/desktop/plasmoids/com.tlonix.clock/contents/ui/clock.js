// What the clock panel works out, with nothing drawn: tried on its own by
// distro/tests/clock.qml. (Qt's JavaScript has no flatMap.)
//
// What it has to say it gives back in English, marked, with the values that
// belong in it: [sentence, { n: 3 }]. Who shows it says it (Words.t(...what)).
.pragma library
.import "words.js" as Words

// ── days ────────────────────────────────────────────────────────────────────
// Days are held at noon: where the clocks change at midnight, that day has none.
function dayOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); }
/** Six weeks around a month, from the first day of the week here (0: Sunday). */
function month(year, m, first) {
    const lead = (new Date(year, m, 1, 12).getDay() - first + 7) % 7, out = [];
    for (let i = 0; i < 42; i++) out.push(new Date(year, m, 1 - lead + i, 12));
    return out;
}
function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
/** Whole days from one day to another. */
function away(from, to) { return Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000); }
/** A day, and how far away it is; {date} is written by who shows it. */
function awayWords(n) {
    const says = n === 0 ? "{date}" : n === 1 ? Words.mark("{date}, tomorrow") : n === -1 ? Words.mark("{date}, yesterday")
        : n > 0 ? Words.mark("{date}, in {n} days") : Words.mark("{date}, {n} days ago");
    return [says, { n: Math.abs(n) }];
}

/** ISO 8601: the week that holds this day's Thursday. */
function week(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

// ── the weather ─────────────────────────────────────────────────────────────
function sky(code) {
    if (code === 0) return [Words.mark("Clear sky"), "weather-clear"];
    if (code === 1) return [Words.mark("Mostly clear"), "weather-few-clouds"];
    if (code === 2) return [Words.mark("Some clouds"), "weather-clouds"];
    if (code === 3) return [Words.mark("Overcast"), "weather-many-clouds"];
    if (code === 45 || code === 48) return [Words.mark("Fog"), "weather-fog"];
    if (code === 56 || code === 57 || code === 66 || code === 67) return [Words.mark("Freezing rain"), "weather-freezing-rain"];
    if (code >= 51 && code <= 55) return [Words.mark("Drizzle"), "weather-showers-scattered"];
    if (code >= 61 && code <= 65) return [Words.mark("Rain"), "weather-showers"];
    if (code >= 80 && code <= 82) return [Words.mark("Showers"), "weather-showers"];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return [Words.mark("Snow"), "weather-snow"];
    if (code >= 95) return [Words.mark("Thunderstorm"), "weather-storm"];
    return ["", "weather-none-available"];
}
/** Some of these have a night of their own; the others look the same in the dark. */
function icon(code, day) {
    const name = sky(code)[1];
    return !day && ["weather-clear", "weather-few-clouds", "weather-clouds"].indexOf(name) >= 0 ? name + "-night" : name;
}
/** The forecast's answer, in degrees Celsius, or null where it is not one. */
function weather(text) {
    try {
        const o = JSON.parse(text), c = o.current, d = o.daily;
        if (typeof c.temperature_2m !== "number") return null;
        return { temp: c.temperature_2m, code: c.weather_code, day: c.is_day === 1,
                 days: d.time.map((t, i) => ({ date: new Date(t + "T12:00"), code: d.weather_code[i], high: d.temperature_2m_max[i], low: d.temperature_2m_min[i] })) };
    } catch (e) { return null; }
}
function degrees(celsius, fahrenheit) { return Math.round(fahrenheit ? celsius * 9 / 5 + 32 : celsius) || 0; } // (never -0)
/** Fahrenheit is for the United States. A computer set to American English in
 * Zurich has American measures too, so the place has to say so as well. */
const STATES = ["Adak", "Anchorage", "Boise", "Chicago", "Denver", "Detroit", "Indiana", "Juneau", "Kentucky", "Los_Angeles", "Menominee", "Metlakatla", "New_York", "Nome", "North_Dakota", "Phoenix", "Sitka", "Yakutat"];
function fahrenheit(units, zone, american) {
    if (units) return units === "f";
    const at = String(zone).split("/");
    return american && (zone === "Pacific/Honolulu" || (at[0] === "America" && STATES.indexOf(at[1]) >= 0));
}

// ── alarms and timers, as KClock's service keeps them ───────────────────────
/** The names of what is under a path, from the service's own description of it. */
function below(xml) {
    const out = [], node = /<node name="([0-9a-f]{32})"/g;
    let m;
    while ((m = node.exec(String(xml)))) out.push(m[1]);
    return out;
}
/** The name as the service wants it back. Without the braces it does nothing, and says nothing. */
function braced(id) { return "{" + id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") + "}"; }
/** An answer's values, out of the wrappers the bus puts around numbers and words. */
function plain(map) {
    const out = {};
    for (const k in map) { const v = map[k]; out[k] = v !== null && typeof v === "object" && "value" in v ? v.value : v; }
    return out;
}
function remains(timer, now) { return timer.length - timer.elapsed - (timer.running ? (now - timer.seen) / 1000 : 0); }

/** When it rings: on which days, or the day of the one time. */
function repeats(alarm, now) {
    const days = alarm.daysOfWeek;
    if (days === 127) return [Words.mark("Every day"), {}];
    if (days === 31) return [Words.mark("Weekdays"), {}];
    if (days === 96) return [Words.mark("Weekends"), {}];
    // Some days: their numbers (0 is Sunday), for who has the region's names for them.
    if (days) return ["{days}", { days: [1, 2, 3, 4, 5, 6, 0].filter((d, i) => days & (1 << i)) }];
    if (!alarm.enabled || !alarm.nextRingTime) return [Words.mark("Once"), {}];
    const n = away(now, new Date(alarm.nextRingTime * 1000));
    return [n === 0 ? Words.mark("Once, today") : n === 1 ? Words.mark("Once, tomorrow") : Words.mark("Once, in {n} days"), { n: n }];
}
/** "7:30", "7", "19.30", "7 pm", and as others write it: "7 Uhr 30", "7.30 Uhr", "19h", "7 h 30", "7:30 p. m.".
 * [hours, minutes], or null. */
function hour(text) {
    const t = String(text).trim().replace(/(\d)\s*(uhr|h)$/i, "$1").replace(/([ap])\.?\s?m\.?$/i, "$1m");
    const m = /^(\d{1,2})(?:\s*(?:[:.h]|uhr)\s*(\d{2}))?\s*([ap]m)?$/i.exec(t) || /^(\d{1,2})(\d{2})\s*([ap]m)?$/i.exec(t);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    if (m[3]) { if (h < 1 || h > 12) return null; h = h % 12 + (/^p/i.test(m[3]) ? 12 : 0); }
    return h > 23 || min > 59 ? null : [h, min];
}
function two(n) { return (n < 10 ? "0" : "") + n; }
function left(seconds) {
    const s = Math.max(0, Math.round(seconds)), h = Math.floor(s / 3600);
    return (h ? h + ":" + two(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + two(s % 60);
}
/** What a timer is called: how long it is. */
function long(seconds) {
    const m = Math.round(seconds / 60);
    return seconds < 60 ? [Words.mark("{n} s"), { n: seconds }] : m % 60 || m < 60 ? [Words.mark("{n} min"), { n: m }] : [Words.mark("{n} h"), { n: m / 60 }];
}

// ── other cities ────────────────────────────────────────────────────────────
// A city is kept as "Zone" or "Zone|Name": Munich has no zone of its own.
function zoneOf(city) { return String(city).split("|")[0]; }
function cityOf(city) { const p = String(city).split("|"); return p[1] || p[0].split("/").pop().replace(/_/g, " "); }
/** Words as they are compared: no accents, no case, no signs. */
function bare(t) { return String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/ł/g, "l").replace(/[^a-z0-9]+/g, " ").trim(); }
/** Up to four cities whose name begins so, those with a zone of their own first.
 * `named` gives a zone's city as the person's language has it, where the system knows. */
function find(words, zones, more, have, named) {
    const q = bare(words);
    if (q.length < 2) return [];
    const taken = {}, whole = [], begin = [], within = [];
    const both = city => named && city.indexOf("|") < 0 ? [bare(named(city)), bare(cityOf(city))] : [bare(cityOf(city))];
    for (const c of have) for (const n of both(c)) taken[n] = true;
    function look(city) {
        const names = both(city);
        if (names.some(n => taken[n])) return;
        const to = names.indexOf(q) >= 0 ? whole : names.some(n => n.startsWith(q)) ? begin : names.some(n => (" " + n).indexOf(" " + q) >= 0) ? within : null;
        if (to) { for (const n of names) taken[n] = true; to.push(city); }
    }
    for (const z of zones) if (z.indexOf("/") > 0) look(z);
    for (const z in more) for (const name of more[z]) look(z + "|" + name);
    return whole.concat(begin, within).slice(0, 4);
}

// ── news: only from addresses the person gave ───────────────────────────────
const MOST = 8;             // lines shown, shared by all sources
const LARGEST = 2000000;    // characters; a feed has a tenth of that
function source(text) {
    const t = String(text).trim().replace(/^(feed:)?(http:\/\/)?/i, ""), url = /^https:\/\//i.test(t) ? t : "https://" + t;
    return /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/[^\s"'<>\\]*)?$/i.test(url) ? url : "";
}
function host(url) { return (/^https?:\/\/(?:www\.)?([^/:]+)/i.exec(url) || ["", ""])[1]; }

const NAMED = (function () {
    const out = { amp: 38, lt: 60, gt: 62, quot: 34, apos: 39, ndash: 8211, mdash: 8212, lsquo: 8216, rsquo: 8217, sbquo: 8218, ldquo: 8220, rdquo: 8221, bdquo: 8222, hellip: 8230, bull: 8226, euro: 8364, trade: 8482, lsaquo: 8249, rsaquo: 8250, OElig: 338, oelig: 339, Scaron: 352, scaron: 353 };
    "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml"
        .split(" ").forEach((name, i) => { out[name] = 160 + i; });
    return out;
})();
function signs(t) {
    return t.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z][a-z0-9]{1,7});/gi, (all, s) => {
        const n = s[0] !== "#" ? NAMED[s] : /^#x/i.test(s) ? parseInt(s.slice(2), 16) : Number(s.slice(1));
        return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : n === undefined ? all : " ";
    });
}
/** A title as words. Most are HTML packed into XML, so signs are read twice. */
function words(t) {
    const bared = signs(t.split("<![CDATA[").join("").split("]]>").join(""));
    return signs(bared.replace(/<\/?[a-z][^<>]*>/gi, "")).replace(/\s+/g, " ").trim().slice(0, 200);
}
/** What stands in the first <name …>…</name>, and the tag itself. Found by looking
 * for words, not by a pattern: a feed made to hang a pattern would hang the desktop. */
function between(xml, name, from) {
    for (let at = xml.indexOf("<" + name, from); at >= 0; at = xml.indexOf("<" + name, at + 1)) {
        if (!/[\s/>]/.test(xml[at + name.length + 1] || "")) continue;
        const open = xml.indexOf(">", at);
        if (open < 0) return null;
        const tag = xml.slice(at, open + 1);
        if (tag.endsWith("/>")) return { tag: tag, inside: "", end: open + 1 };
        const close = xml.indexOf("</" + name, open);
        if (close < 0) return null;
        return { tag: tag, inside: xml.slice(open + 1, close), end: close + name.length + 3 };
    }
    return null;
}
function attribute(tag, name) { const m = new RegExp("[\\s\"']" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "i").exec(tag); return m ? signs(m[1] || m[2] || "") : ""; }
function web(url) { const t = signs(String(url).split("<![CDATA[").join("").split("]]>").join("")).trim(); return /^https?:\/\/[^\s"'<>\\]+$/i.test(t) ? t : ""; }
/** The page an entry leads to: Atom's "alternate" before its other links. */
function leads(xml) {
    let other = "";
    for (let at = 0, n = 0, l; n < 20 && (l = between(xml, "link", at)); n++, at = l.end) {
        const to = web(attribute(l.tag, "href") || l.inside), rel = attribute(l.tag, "rel");
        if (to && (!rel || rel === "alternate")) return to;
        if (to && !other && rel !== "self" && rel !== "enclosure") other = to;
    }
    const guid = other ? null : between(xml, "guid", 0);
    return other || (guid && attribute(guid.tag, "isPermaLink") !== "false" ? web(guid.inside) : "");
}
/** RSS or Atom: the newest few, as words and a web address; null where it is neither. */
function headlines(xml, url, most) {
    const head = xml.slice(0, 3000);
    const name = /<(rss|rdf:RDF)[\s>]/i.test(head) ? "item" : /<feed[\s>]/i.test(head) ? "entry" : "";
    if (!name) return null;
    const out = [];
    for (let at = 0, n = 0, e; n < 200 && out.length < most && (e = between(xml, name, at)); at = e.end, n++) {
        const entry = e.inside.slice(0, 50000), title = between(entry, "title", 0), to = leads(entry);
        const said = title ? words(title.inside.slice(0, 2000)) : "";
        if (said && to) out.push({ words: said, at: to, from: host(url), url: url });
    }
    return out;
}
/** Somebody gives the address of the paper, not of its feed: the page says where that is. */
function feedOf(html, page) {
    const head = html.slice(0, 300000);
    for (let at = head.indexOf("<link"), n = 0, end; at >= 0 && n < 200 && (end = head.indexOf(">", at)) > 0; at = head.indexOf("<link", end), n++) {
        const tag = head.slice(at, end + 1);
        if (!/application\/(rss|atom)\+xml/i.test(attribute(tag, "type"))) continue;
        const to = attribute(tag, "href").trim(), root = (/^https:\/\/[^/]+/i.exec(page) || [""])[0];
        const url = /^https?:\/\//i.test(to) ? to : /^\/\//.test(to) ? "https:" + to : to[0] === "/" ? root + to : root + "/" + to;
        if (to && source(url)) return source(url);
    }
    return "";
}
/** The lines there are, shared: one from each source in turn, then each source's together. */
function share(lists, most) {
    const take = lists.map(() => 0);
    let n = 0;
    for (let more = true; more && n < most;) {
        more = false;
        for (let i = 0; i < lists.length && n < most; i++) if (take[i] < lists[i].length) { take[i]++; n++; more = true; }
    }
    return lists.reduce((all, list, i) => all.concat(list.slice(0, take[i])), []);
}
