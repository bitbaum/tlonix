.pragma library
// What the desktops of one shell know of each other.
//
// One graphics card draws every screen, and one thread of the shell prepares
// every frame, so a desktop that counts its frames is counting the others'
// work as well. Plasma loads every wallpaper into one engine, which makes the
// state of this file common to all of them: whose turn it is to measure, when
// something last changed, and the two things they change together or not at
// all, because the weather is the same on every screen: how finely a World is
// drawn in fast weather (rain, snow, a strong wind), and how many frames a
// second anything is drawn at most. Nothing here leaves the process. Were
// each desktop to get an engine of its own, each would simply find itself
// alone here; that is why they also begin at different moments (Sky.qml: by
// the number of their screen).
var holder = "", since = 0, quiet = 0, joined = 0, tried = 0, last = {};
var fast = 2, most = 30;
// The paces there are, in frames a second.
var paces = [30, 20, 15, 10, 6, 4];

function join() { joined += 1; return "desk " + joined; }
function leave(id) { delete last[id]; gone(id); if (holder === id) holder = ""; }

// A desktop has drawn a frame.
function drew(id, now) { last[id] = now; }
// How many desktops are drawing now, the one asking counted.
function count(now) { let n = 0; for (const id in last) if (now - last[id] < 3000) n += 1; return Math.max(1, n); }

// One measures at a time. A turn nobody gave back (its desktop went away) ends after a minute.
function take(id, now) {
    if (holder !== "" && holder !== id && now - since < 60000) return false;
    holder = id; since = now; quiet = now;
    return true;
}
function release(id, now) { if (holder === id) { holder = ""; quiet = now; } }
function measuring(id, now) { return holder !== "" && holder !== id && now - since < 60000; }

// Something changed (a tier, a pace, a World held still or moving again):
// what was counted before this moment says nothing about what comes after it.
function changed(now) { quiet = now; }
function quietAt() { return quiet; }

function fastTier() { return fast; }
function setFastTier(tier, now) { fast = tier; quiet = now; }
function pace() { return most; }
function setPace(fps, now) { most = fps; quiet = now; }
// The next pace under this one, or 0 when there is none.
function slower(fps) { for (const p of paces) if (p < fps) return p; return 0; }
function faster(fps) { let f = 0; for (const p of paces) if (p > fps) f = p; return f; }

// Asking for more again (a finer tier, a faster pace) is one desktop's errand at a time too.
function mayTry(now) { if (now - tried < 240000) return false; tried = now; return true; }

// A wish for another World, made on one desktop (a click on its emblem), is
// every desktop's: each one that listens is told, and goes there itself.
var listeners = {};
function listen(id, heard) { listeners[id] = heard; }
function deaf(id) { delete listeners[id]; }
function wish(what) { for (const id in listeners) listeners[id](what); }

// The emblem stands in the same place on every screen: the first one that is
// free on all of them. `mine` says which places are free here, `places` which
// places are meant (between two Worlds, two desktops may mean different ones,
// and then have nothing to agree on). Where no place is free on all, each
// desktop takes the first of its own; -1 is none.
var open = {};
function samePlace(id, places, mine) {
    open[id] = { places: places, free: mine };
    const all = Object.values(open).filter(o => o.places === places);
    const shared = mine.findIndex((_, i) => all.every(o => o.free[i]));
    return shared >= 0 ? shared : mine.indexOf(true);
}

// Which look each desktop has now and why, for the settings page to say.
var looks = {};
function shows(id, look, why) { looks[id] = { look: look, why: why }; }
function gone(id) { delete looks[id]; delete open[id]; delete listeners[id]; }
function shown() { const out = []; for (const id in looks) out.push(looks[id]); return out; }
