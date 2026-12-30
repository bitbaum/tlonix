// Run once by Plasma for each person, in no fixed order with the others here.
// The clock in the bar becomes Tlonix's, with the cities, the hours and the
// first day somebody had chosen in it. Left alone: a bar without our menu, and
// a clock somebody has given another look, seconds, or calendars of their own.
// Somebody who had refused the weather in the wallpaper has refused it here too.
const refused = desktops().some(function (d) {
    if (d.wallpaperPlugin !== "com.tlonix.sky") return false;
    d.currentConfigGroup = ["Wallpaper", "com.tlonix.sky", "General"];
    return String(d.readConfig("Weather", "true")) === "false";
});
panels().forEach(function (panel) {
    const all = panel.widgets();
    const has = function (type) { return all.filter(function (w) { return w.type === type; })[0]; };
    const old = has("org.kde.plasma.digitalclock"), kickoff = has("org.kde.plasma.kickoff");
    // Our menu, or Plasma's with our emblem, which tlonix_own_parts.js is about to change.
    let ours = !!has("com.tlonix.launcher");
    if (!ours && kickoff) {
        kickoff.currentConfigGroup = ["General"];
        ours = String(kickoff.readConfig("icon", "")).indexOf("tlonix") >= 0;
    }
    if (!ours || !old || has("com.tlonix.clock")) return;
    old.currentConfigGroup = ["Appearance"];
    const read = function (key, otherwise) { return String(old.readConfig(key, otherwise)); };
    if (read("showSeconds", "1") !== "1" || read("dateFormat", "shortDate") !== "shortDate"
        || read("autoFontAndSize", "true") !== "true" || read("enabledCalendarPlugins", "") !== "") return;
    const cities = read("selectedTimeZones", "").split(",").filter(function (z) { return z.indexOf("/") > 0; }).slice(0, 6);
    const hours = { "0": "12", "2": "24" }[read("use24hFormat", "1")], day = Number(read("firstDayOfWeek", "-1"));
    const place = old.index, key = old.globalShortcut;
    old.remove();
    const clock = panel.addWidget("com.tlonix.clock");
    clock.index = place;
    if (key) clock.globalShortcut = key;
    clock.currentConfigGroup = ["General"];
    if (refused) clock.writeConfig("weather", false);
    if (cities.length) clock.writeConfig("cities", cities);
    if (hours) clock.writeConfig("hours", hours);
    if (day >= 0 && day < 7) clock.writeConfig("firstDay", day);
    clock.reloadConfig();
});
