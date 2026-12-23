// Loaded into KWin by the guide service at start (and unloaded when it
// stops), so nothing in the person's KWin configuration is rewritten.
// It gives Virgil a global shortcut and puts its windows in their place.
//
// The quick window (title "Virgil (quick)", Meta+Space): centred, a fifth of
// the way down the screen the person is looking at (it grows downward as it
// has more to show), above other windows, out of the window switcher. In the
// task bar it is his own button: Plasma takes a program's button away while a
// window of it is open that the bar may not show. Pressing the button then
// closes him, as the shortcut does. Dragged somewhere else, it opens there from then on.
// The app window (title "Virgil", the menu and the panel): a normal window,
// framed, in the task bar, where the person puts it.

function isGuide(w) {
  return w && (w.resourceClass === "tlonix-guide" || w.desktopFileName === "tlonix-guide");
}

function isApp(w) {
  return w.caption === "Virgil";
}

// Where the person last dragged the quick window, for this login.
var moved = null;

function place(w) {
  var area = workspace.clientArea(KWin.MaximizeArea, workspace.activeScreen, workspace.currentDesktop);
  var g = w.frameGeometry;
  var x = Math.round(area.x + (area.width - g.width) / 2);
  var y = Math.round(area.y + area.height * 0.2);
  if (moved) {
    x = Math.max(area.x, Math.min(moved.x, area.x + area.width - g.width));
    y = Math.max(area.y, Math.min(moved.y, area.y + area.height - 96));
  }
  w.frameGeometry = { x: x, y: y, width: g.width, height: g.height };
}

function adopt(w) {
  if (!isGuide(w)) return;
  if (isApp(w)) {
    w.keepAbove = false;
    w.skipTaskbar = false;
    w.skipSwitcher = false;
    w.skipPager = false;
    w.onAllDesktops = false;
    w.noBorder = false;
  } else {
    w.keepAbove = true;
    w.skipTaskbar = false;
    w.skipSwitcher = true;
    w.skipPager = true;
    w.onAllDesktops = true;
    w.noBorder = true;
    place(w);
    w.minimizedChanged.connect(function () {
      if (w.minimized && !isApp(w)) toggleGuide();
    });
    w.interactiveMoveResizeFinished.connect(function () {
      if (!isApp(w)) moved = { x: w.frameGeometry.x, y: w.frameGeometry.y };
    });
  }
  workspace.activeWindow = w;
}

workspace.windowAdded.connect(adopt);
workspace.windowList().forEach(adopt);

function toggleGuide() {
  callDBus("com.tlonix.Guide", "/com/tlonix/Guide", "com.tlonix.Guide", "Toggle");
}

function listenGuide() {
  callDBus("com.tlonix.Guide", "/com/tlonix/Guide", "com.tlonix.Guide", "Listen");
}

// On Tlonix this key and those that open things are Plasma's own shortcuts
// (tlonix.keys), so they work without Virgil. Elsewhere they are registered here.
if ("@@SHORTCUTS@@" !== "declarative") {
  registerShortcut("Tlonix Guide", "Virgil: say what you want", "@@SHORTCUT@@", toggleGuide);
}

var altShortcut = "@@ALT_SHORTCUT@@";
if (altShortcut && altShortcut !== "@@SHORTCUT@@") {
  registerShortcut("Tlonix Guide (Quick)", "Virgil: open from anywhere", altShortcut, toggleGuide);
}

// Always here: only a shortcut of KWin's tells when the key is let go.
var listenShortcut = "@@LISTEN_SHORTCUT@@";
if (listenShortcut && listenShortcut !== "@@SHORTCUT@@" && listenShortcut !== altShortcut) {
  registerShortcut("Tlonix Guide (Speak)", "Virgil: speak what you want", listenShortcut, listenGuide);
}

// The keys that open things (server/keys.mjs).
var keys = JSON.parse('@@KEYS@@');
keys.forEach(function (k) {
  registerShortcut(k.name, k.text, k.key, function () {
    callDBus("com.tlonix.Guide", "/com/tlonix/Guide", "com.tlonix.Guide", "Key", k.id);
  });
});
