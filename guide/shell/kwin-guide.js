// Loaded into KWin by the guide service at start (and unloaded when it
// stops), so nothing in the person's KWin configuration is rewritten.
// It gives Virgil a global shortcut and puts its window in its place:
// centred, low on the screen the person is looking at, above other windows,
// out of the task bar and the window switcher.

function isGuide(w) {
  return w && (w.resourceClass === "tlonix-guide" || w.desktopFileName === "tlonix-guide");
}

function place(w) {
  var area = workspace.clientArea(KWin.MaximizeArea, workspace.activeScreen, workspace.currentDesktop);
  var g = w.frameGeometry;
  var x = Math.round(area.x + (area.width - g.width) / 2);
  var y = Math.round(area.y + area.height * 0.6 - g.height / 2);
  y = Math.max(area.y + 24, Math.min(y, area.y + area.height - g.height - 16));
  w.frameGeometry = { x: x, y: y, width: g.width, height: g.height };
}

function adopt(w) {
  if (!isGuide(w)) return;
  w.keepAbove = true;
  w.skipTaskbar = true;
  w.skipSwitcher = true;
  w.skipPager = true;
  w.onAllDesktops = true;
  w.noBorder = true;
  place(w);
  workspace.activeWindow = w;
}

workspace.windowAdded.connect(adopt);
workspace.windowList().forEach(adopt);

function toggleGuide() {
  callDBus("com.tlonix.Guide", "/com/tlonix/Guide", "com.tlonix.Guide", "Toggle");
}

registerShortcut("Tlonix Guide", "Virgil: say what you want", "@@SHORTCUT@@", toggleGuide);

var altShortcut = "@@ALT_SHORTCUT@@";
if (altShortcut && altShortcut !== "@@SHORTCUT@@") {
  registerShortcut("Tlonix Guide (Quick)", "Virgil: open from anywhere", altShortcut, toggleGuide);
}
