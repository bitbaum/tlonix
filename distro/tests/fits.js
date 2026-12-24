// What somebody has to read or press stays whole at every size of screen.
// Used by the stands beside this file (login.qml and the like): they draw a
// real part of the desktop at one size after another and ask this for what
// is wrong with it. An empty answer is a pass.
.pragma library
.import "words.js" as Words

// Everything drawn under `root`, with where it is and what cuts it off.
function seen(root) {
    const found = [];
    (function look(item, cut) {
        for (const child of item.children) {
            if (!child.visible || child.opacity < 0.05) continue;
            const at = child.mapToItem(root, 0, 0, child.width, child.height);
            const box = { left: at.x, top: at.y, right: at.x + at.width, bottom: at.y + at.height };
            found.push({ item: child, box: box, cut: cut });
            look(child, child.clip ? meet(cut, box) : cut);
        }
    })(root, { left: 0, top: 0, right: root.width, bottom: root.height });
    return found;
}
function meet(a, b) {
    return { left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) };
}
// Partly scrolled out of a list that can be scrolled: that is what lists do.
function scrolled(s, root) {
    const c = s.cut, whole = c.left <= 0 && c.top <= 0 && c.right >= root.width && c.bottom >= root.height;
    return !whole && (s.box.left < c.left - 1 || s.box.right > c.right + 1 || s.box.top < c.top - 1 || s.box.bottom > c.bottom + 1);
}
function empty(a) { return a.right - a.left < 1 || a.bottom - a.top < 1; }
function say(a) { return [a.left, a.top, a.right - a.left, a.bottom - a.top].map(Math.round).join(" "); }

// Words: a Text or a TextInput with something in it.
function isWords(item) { return typeof item.text === "string" && item.text.length > 0 && item.font !== undefined && item.contentWidth !== undefined; }
// Something to press: a MouseArea (it has pressedButtons) that is switched on.
function isPressed(item) { return item.pressedButtons !== undefined && item.containsPress !== undefined && item.enabled; }

// Our own words are never cut short; a name or a title may be. (Those with a
// {name} in them carry somebody else's words, and are not looked at.)
function ours() {
    const said = {};
    for (const english in Words.TABLE) if (english.indexOf("{") < 0) said[Words.of(english)] = true;
    return said;
}

function faults(root, how) {
    const own = ours();
    const wrong = [], all = seen(root), finger = (how && how.finger) || 0;
    const words = all.filter(function (s) { return isWords(s.item); });
    const presses = all.filter(function (s) { return isPressed(s.item) && !(how && how.whole && how.whole(s.item)); });
    for (const s of words) {
        const inSight = meet(s.box, s.cut);
        if (empty(inSight) || scrolled(s, root)) continue;
        // (Where the letters are, not the box they may use.)
        const t = s.item, at = t.mapToItem(root, t.leftPadding || 0, 0);
        const line = Math.min(t.contentWidth, t.width || t.contentWidth);
        if (at.x < -1 || at.x + line > root.width + 1 || s.box.top < -1 || s.box.top + t.contentHeight > root.height + 1)
            wrong.push('"' + t.text + '" runs off the screen: ' + say(s.box));
        if (t.truncated && own[t.text]) wrong.push('"' + t.text + '" is cut short: ' + say(s.box));
        if (t.elide === 0 && t.wrapMode === 0 && t.width > 0 && t.contentWidth > t.width + 1.5)
            wrong.push('"' + t.text + '" is wider than its place: ' + Math.round(t.contentWidth) + " in " + Math.round(t.width));
        if (t.height > 0 && t.contentHeight > t.height + 1.5)
            wrong.push('"' + t.text + '" is taller than its place: ' + Math.round(t.contentHeight) + " in " + Math.round(t.height));
    }
    for (const s of presses) {
        const inSight = meet(s.box, s.cut);
        if (empty(inSight) || scrolled(s, root)) continue;
        if (finger && (s.box.right - s.box.left < finger - 0.5 || s.box.bottom - s.box.top < finger - 0.5))
            wrong.push("too small for a finger: " + say(s.box));
        if (s.box.left < -11 || s.box.right > root.width + 11 || s.box.top < -1 || s.box.bottom > root.height + 1)
            wrong.push("to be pressed, and off the screen: " + say(s.box));
    }
    // No two words, and no two things to press, on top of each other.
    const each = function (list, what) {
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
            const over = meet(meet(list[i].box, list[i].cut), meet(list[j].box, list[j].cut));
            if (over.right - over.left > 2 && over.bottom - over.top > 2)
                wrong.push(what + " lie over each other: " + say(list[i].box) + " (" + (list[i].item.text || "") + ") and " + say(list[j].box) + " (" + (list[j].item.text || "") + ")");
        }
    };
    each(words, "words");
    each(presses, "things to press");
    return wrong;
}
