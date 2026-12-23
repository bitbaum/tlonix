// Run once by Plasma for each person, as tlonix_own_parts.js is: the control
// for what plays goes into the bar that has Tlonix's launcher, before the
// tray. (Plasma's own for the same is taken out of the tray by our notices,
// which live there.) A bar somebody built without our launcher is left alone.
panels().forEach(function (panel) {
    const all = panel.widgets();
    const has = function (type) { return all.filter(function (w) { return w.type === type; })[0]; };
    const tray = has("org.kde.plasma.systemtray");
    if (!has("com.tlonix.launcher") || !tray || has("com.tlonix.playing")) return;
    const place = tray.index;
    panel.addWidget("com.tlonix.playing").index = place;
});
