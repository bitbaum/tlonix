.pragma library
// What Tlonix's own desktop says, in the language of the person who reads it:
// the login, the locked screen, the launcher, the notices, the player, the
// on-screen displays and the sky.
//
//   text: Words.t("Shut down")
//   text: Words.t("Quiet until {time}", { time: ... })
//   text: Words.t("{n} new", { n: 3 })        `n` decides between one and several
//
// The English sentence is the key; words.json holds the others, and words.py
// puts those that a folder uses in here when the desktop is built. (KDE's own
// way needs a compiled catalogue per part, and neither the login nor a plain
// `qml` has one.) Always a whole sentence with {names} in it, never pieces put
// together: another language puts them in another order.
var TABLE = {};

// The first language of the person's that we have: "" is English, null is none of them.
function choose(wanted) {
    for (const name of wanted) {
        const code = name.split(/[-_]/)[0];
        if (code === "en") return "";
        if (code === "pt") return "pt-BR";
        if (["de", "es", "fr"].indexOf(code) >= 0) return code;
    }
    return null;
}
var language = choose(Qt.locale().uiLanguages);
// Switzerland and Liechtenstein write no ß.
var plainS = language === "de" && [Qt.locale().name].concat(Qt.locale().uiLanguages).some(name => /^de.*[-_](CH|LI)$/.test(name));

function t(english, values) {
    const entry = TABLE[english];
    let said = (entry || {})[language || "en"];
    if (said && typeof said === "object") {
        const n = Number((values || {}).n);
        said = n === 1 || (n === 0 && (language === "fr" || language === "pt-BR")) ? said.one : said.other;
    }
    said = said || english;
    if (plainS) said = said.replace(/ß/g, "ss");
    return said.replace(/\{(\w+)\}/g, (whole, name) => values && values[name] !== undefined ? String(values[name]) : whole);
}

// Where one of KDE's models brings the word: theirs, so that it is the one KDE
// uses everywhere else. In English ours: KDE writes "Shut Down".
function theirs(english, kde) { return language === "" || !kde ? t(english) : String(kde); }

// A sentence that is said somewhere else: here it is only named, so that the build finds it.
function mark(english) { return english; }
// And the saying of it: a name out of a list (a World's), or one that was marked.
function of(english) { return t(String(english)); }
