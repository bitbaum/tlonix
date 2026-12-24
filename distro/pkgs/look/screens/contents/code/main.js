// A screen was plugged in (or taken away): tlonix-look gives a new one the
// sky and the bar. KWin only says that it happened; what is to be done, and
// whether this person wants it, is decided there.
workspace.screensChanged.connect(function () {
  callDBus("org.freedesktop.systemd1", "/org/freedesktop/systemd1", "org.freedesktop.systemd1.Manager",
    "StartUnit", "tlonix-screens.service", "replace");
});
