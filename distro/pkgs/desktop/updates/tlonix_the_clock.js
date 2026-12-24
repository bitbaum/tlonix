// Run once by Plasma for each person, as tlonix_own_parts.js is, and after it:
// they run in the order of their names, and this one looks for our launcher.
// The clock in the bar becomes Tlonix's, with the cities somebody had chosen in it. A bar
// somebody built without our launcher is left alone.
panels().forEach(function (panel) {
    const all = panel.widgets();
    const has = function (type) { return all.filter(function (w) { return w.type === type; })[0]; };
    const old = has("org.kde.plasma.digitalclock");
    if (!has("com.tlonix.launcher") || !old || has("com.tlonix.clock")) return;
    old.currentConfigGroup = ["Appearance"];
    const cities = String(old.readConfig("selectedTimeZones", "")).split(",").filter(function (z) { return z.indexOf("/") > 0; }).slice(0, 6);
    const place = old.index, key = old.globalShortcut;
    old.remove();
    const clock = panel.addWidget("com.tlonix.clock");
    clock.index = place;
    if (key) clock.globalShortcut = key;
    if (cities.length) {
        clock.currentConfigGroup = ["General"];
        clock.writeConfig("cities", cities);
        clock.reloadConfig();
    }
});
