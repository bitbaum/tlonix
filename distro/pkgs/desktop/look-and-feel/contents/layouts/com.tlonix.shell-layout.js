// The desktop a person meets the first time they log in. Plasma runs this
// once, when it finds no panels of theirs; whatever they move, add or remove
// afterwards is theirs and is not touched again.
//
// One panel along the lower edge of every screen (a film may fill one of
// them, and the windows must still be reachable), where people look for it: the menu of
// programs and the programs on the left, what the computer has to report and
// the time on the right, and in the corner the button that puts every window
// away and back. No pager. (Before, it was a small dock in the middle, and
// the first person who used it could not find their way around it. Virgil can
// turn it into a Mac's or Windows' layout: guide/server/desks.mjs, whose
// "tlonix" is this one.)
for (let screen = 0; screen < screenCount; screen++) {
    const panel = new Panel;
    panel.screen = screen;
    panel.location = "bottom";
    panel.height = 2 * Math.ceil(gridUnit * 2.5 / 2);
    panel.floating = true;
    panel.lengthMode = "fill";
    panel.hiding = "none";
    panel.opacity = "adaptive";

    panel.addWidget("com.tlonix.launcher");

    const tasks = panel.addWidget("org.kde.plasma.icontasks");
    tasks.currentConfigGroup = ["General"];
    tasks.writeConfig("launchers", [
        "applications:tlonix-guide.desktop",
        "preferred://browser",
        "preferred://filemanager",
        "applications:tlonix-terminal.desktop",
        "applications:tlonix-music.desktop",
    ]);

    panel.addWidget("org.kde.plasma.marginsseparator");
    // What plays, with the hand on it; not there when nothing does.
    panel.addWidget("com.tlonix.playing");
    // (Plasma's own notices are in every new tray unless the tray knows them
    // already. Ours are there instead: com.tlonix.notices.)
    const tray = panel.addWidget("org.kde.plasma.systemtray");
    tray.currentConfigGroup = ["General"];
    tray.writeConfig("knownItems", ["org.kde.plasma.notifications"]);
    tray.reloadConfig();

    const clock = panel.addWidget("org.kde.plasma.digitalclock");
    clock.currentConfigGroup = ["Appearance"];
    clock.writeConfig("showDate", true);

    panel.addWidget("org.kde.plasma.showdesktop");
}

// The sky, on every desktop there is at this moment. (A screen added later
// gets it from tlonix-look.)
for (const d of desktopsForActivity(currentActivity())) {
    d.wallpaperPlugin = "com.tlonix.sky";
}
