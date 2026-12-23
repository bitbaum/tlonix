// Run once by Plasma for each person (its shell runs what is in this folder
// one time, also for somebody new): the menu becomes Tlonix's launcher. A
// menu somebody put there themselves is left alone: only the one Tlonix had
// placed, known by the emblem it wears, is replaced. The notices become
// Tlonix's in every tray: two of them would say everything twice.
const theirs = "org.kde.plasma.notifications", ours = "com.tlonix.notices";
function without(list) {
    return String(list || "").split(",").filter(function (s) { return s && s !== theirs && s !== ours; });
}
panels().forEach(function (panel) {
    panel.widgets().forEach(function (w) {
        if (w.type === "org.kde.plasma.systemtray") {
            w.currentConfigGroup = ["General"];
            w.writeConfig("extraItems", without(w.readConfig("extraItems", "")).concat([ours]));
            w.writeConfig("knownItems", without(w.readConfig("knownItems", "")).concat([ours, theirs]));
            w.reloadConfig();
            return;
        }
        if (w.type !== "org.kde.plasma.kickoff") return;
        w.currentConfigGroup = ["General"];
        if (w.readConfig("icon", "") !== "tlonix-emblem") return;
        const place = w.index, key = w.globalShortcut;
        w.remove();
        const menu = panel.addWidget("com.tlonix.launcher");
        menu.index = place;
        if (key) menu.globalShortcut = key;
    });
});
