// Run once by Plasma for each person (its shell runs what is in this folder
// one time, also for somebody new): the menu becomes Tlonix's launcher. A
// menu somebody put there themselves is left alone: only the one Tlonix had
// placed, known by the emblem it wears, is replaced. (The notices see to
// their own place: plasmoids/com.tlonix.notices/contents/ui/main.qml.)
panels().forEach(function (panel) {
    panel.widgets().forEach(function (w) {
        if (w.type !== "org.kde.plasma.kickoff") return;
        w.currentConfigGroup = ["General"];
        if (w.readConfig("icon", "") !== "tlonix-emblem") return;
        const place = w.index, key = w.globalShortcut;
        w.remove();
        const ours = panel.addWidget("com.tlonix.launcher");
        ours.index = place;
        if (key) ours.globalShortcut = key;
    });
});
