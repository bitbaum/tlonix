// The desktop a person meets the first time they log in. Plasma runs this
// once, when it finds no panels of theirs; whatever they move, add or remove
// afterwards is theirs and is not touched again.
//
// One panel, and it is small: as long as what is in it, in the middle of the
// lower edge, standing free of the edge. The picture behind it stays whole
// everywhere else. In it, from the left: the menu of programs, the programs
// that are open (and four to start), what the computer has to report, the
// time, and the corner that puts every window away and back. No pager.
// (Virgil can turn it into a Mac's or Windows' layout: guide/server/desks.mjs,
// whose "tlonix" is this one.)
const panel = new Panel;
panel.location = "bottom";
panel.height = 2 * Math.ceil(gridUnit * 2.5 / 2);
panel.floating = true;
panel.lengthMode = "fit";
panel.alignment = "center";
panel.hiding = "none";
panel.opacity = "adaptive";

const kickoff = panel.addWidget("org.kde.plasma.kickoff");
kickoff.currentConfigGroup = ["General"];
kickoff.writeConfig("icon", "tlonix-emblem");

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
panel.addWidget("org.kde.plasma.systemtray");

const clock = panel.addWidget("org.kde.plasma.digitalclock");
clock.currentConfigGroup = ["Appearance"];
clock.writeConfig("showDate", false);

panel.addWidget("org.kde.plasma.showdesktop");

// The sky, on every desktop there is at this moment. (A screen added later
// gets it from tlonix-look.)
for (const d of desktopsForActivity(currentActivity())) {
    d.wallpaperPlugin = "com.tlonix.sky";
}
