// There is a bar, and with it this widget, on every screen, and a notice is
// said once. All of them share this file (one Plasma, one engine): the one on
// the first screen speaks, and when it goes, the next.
.pragma library

let all = [];

function elect() {
    let one = null;
    for (const w of all) if (!one || w.screen() < one.screen()) one = w;
    for (const w of all) w.speak(w === one);
}
function join(screen, speak) {
    const me = { screen: screen, speak: speak };
    all.push(me);
    elect();
    return me;
}
function leave(me) {
    all = all.filter(w => w !== me);
    elect();
}
