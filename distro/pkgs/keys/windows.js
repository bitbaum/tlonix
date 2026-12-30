// Loaded by KWin at every login: the keys that do something to a window or go
// to a desktop. Here and not a program started by a key, because it answers at
// once, and because KWin gives most of these actions no key of their own (a key
// written for them in /etc/xdg is never read: KWin's keeper of keys opens the
// person's file alone).
var KEYS = @@KEYS@@; // from distro/keys/scheme.json and tlonix.keys

function add(id, act) {
  if (KEYS[id].key) registerShortcut(KEYS[id].kwin, "Tlonix: " + KEYS[id].name, KEYS[id].key, act);
}

// KWin's own action, by its name: it knows about several screens, and which
// window gets the keyboard when the one in front has gone to another desktop.
function kwin(name) {
  callDBus("org.kde.kglobalaccel", "/component/kwin", "org.kde.kglobalaccel.Component", "invokeShortcut", name);
}

// "Meta+Ctrl+1…4" is one line in the list and a key for each desktop there
// is. Whoever makes a fifth gets the fifth key; the tenth is 0.
function addNumber(id, n, action) {
  var a = KEYS[id];
  if (!a.key) return;
  registerShortcut(a.kwin.replace(/1$/, n), "Tlonix: " + a.name + " " + n, a.key.replace(/1…\d$/, n % 10), function () { kwin(action + n); });
}
var numbered = 0;
function number() {
  while (numbered < Math.min(workspace.desktops.length, 10)) {
    numbered++;
    addNumber("desktopGo", numbered, "Switch to Desktop ");
    addNumber("desktopSend", numbered, "Window to Desktop ");
  }
}
number();
workspace.desktopsChanged.connect(number);

add("fullScreen", function () { workspace.slotWindowFullScreen(); });

// On top of the others and on every desktop, and back. Whether it is so is
// read from the window itself, so nothing here has to remember. The tiles
// leave such a window alone (distro/pkgs/tiles/main.py).
add("pin", function () {
  var w = workspace.activeWindow;
  if (!w || w.specialWindow) return;
  var on = !(w.keepAbove && w.onAllDesktops);
  w.keepAbove = on;
  w.onAllDesktops = on;
  callDBus("org.kde.plasmashell", "/org/kde/osdService", "org.kde.osdService", "showText",
    on ? "window-pin" : "window-unpin", on ? "Stays on top, on every desktop" : "An ordinary window again");
});
