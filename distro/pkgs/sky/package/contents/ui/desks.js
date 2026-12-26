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
var fast = 1, most = 30;
// How finely a World can be drawn. pixels: how many each way, for one of the
// screen's. work: how much a World does for each of them (its uTier: how far it
// looks, how soft its shadows are). Every computer finds its own level by being
// measured; none is told apart by its name or its age.
//   0  half the pixels, put on the screen softly (shaders/soft.frag): mist, not steps
//   1  three quarters
//   2  every pixel
//   3  more pixels than the screen has, so that no edge anywhere shows a step:
//      only where the graphics card has power to spare
var LEVELS = [{ pixels: 0.5, work: 0 }, { pixels: 0.75, work: 1 }, { pixels: 1, work: 2 }, { pixels: 1.35, work: 2 }];
// The paces there are, in frames a second.
var paces = [30, 20, 15, 10, 6, 4];

function join() { joined += 1; return "desk " + joined; }
function leave(id) { delete last[id]; delete sizes[id]; delete managed[id]; gone(id); if (holder === id) holder = ""; }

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

// In calm weather every screen shows a World equally finely too: two screens
// side by side, one sharp and one soft, look like a fault. What was learnt of a
// World is kept as long as the shell runs, so coming back to it begins there.
// A tier that proved too much is not asked for again for an hour.
var calm = {}, news = 0;
// All of it as one word, to be kept in the wallpaper's settings: the next time this computer starts, its
// Worlds are drawn as finely as it can from the first second. It is measured again all the same.
function learnt() { return JSON.stringify(calm); }
function remember(text) {
    try {
        const all = JSON.parse(text || "{}");
        for (const id in all) if (!calm[id] && all[id].tier >= 0 && all[id].tier < LEVELS.length) calm[id] = all[id];
    } catch (e) { /* not ours: measured anew */ }
}
function calmTier(world, begin) { return calm[world] ? calm[world].tier : begin; }
function setCalmTier(world, tier, now) {
    const was = calm[world], down = !was || tier < was.tier;
    calm[world] = { tier: tier, tooFine: down ? tier + 1 : was.tooFine, since: down ? now : was.since };
    quiet = now; news += 1;
}
function mayBeFiner(world, tier, now) { const c = calm[world]; return !c || c.tooFine !== tier || now - c.since > 3600000; }
function refused(world, tier, now) { const c = calm[world]; calm[world] = { tier: c ? c.tier : tier - 1, tooFine: tier, since: now }; news += 1; }
// The screen with the most to draw asks for all of them: what it can do, the others can.
var sizes = {};
function size(id, world, pixels) { sizes[id] = { world: world, pixels: pixels }; }
function largest(id) {
    const mine = sizes[id];
    if (!mine) return true;
    for (const other in sizes) {
        const s = sizes[other];
        if (other !== id && s.world === mine.world && (s.pixels > mine.pixels || (s.pixels === mine.pixels && other < id))) return false;
    }
    return true;
}
// A tier one screen has just managed, another as large manages too: if it seems not to, something was in the way.
var managed = {};
function manages(id, world, tier, now) { const s = sizes[id]; if (s) managed[id] = { world: world, tier: tier, pixels: s.pixels, at: now }; }
function managedBy(id, world, tier, now) {
    const mine = sizes[id];
    for (const other in managed) {
        const m = managed[other];
        if (mine && other !== id && m.world === world && m.tier >= tier && m.pixels >= mine.pixels && now - m.at < 120000) return true;
    }
    return false;
}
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
