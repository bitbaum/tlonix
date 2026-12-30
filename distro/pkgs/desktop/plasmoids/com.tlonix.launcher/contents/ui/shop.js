.pragma library
// What Virgil can get by name. The list is his own (guide/apps.json), put here
// when this is built: `apps` is [{ name, summary, web, keys }], the keys in
// small letters, the everyday programs first. A web app needs no installing:
// it is opened in a window of its own, and kept among the programs. An entry
// with a `wish` says that instead, under its own `picture`.
var apps = [];

function named(words) {
    var q = String(words || "").trim().toLowerCase().replace(/^(get|install|download)\s+/, "");
    if (q.length < 2) return null;
    var near = null;
    for (var i = 0; i < apps.length; i++) {
        var keys = apps[i].keys;
        if (keys.indexOf(q) >= 0) return apps[i];
        if (!near && q.length >= 3 && keys.some(function (k) { return k.indexOf(q) === 0; })) near = apps[i];
    }
    return near;
}
