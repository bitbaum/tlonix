// The plain desktop, for the day Tlonix's own does not start: one panel of
// Plasma's own widgets and a dark colour behind it. No part of it is ours, on
// purpose: whatever of ours fell must not be asked again.
const panel = new Panel;
panel.location = "bottom";
panel.height = 2 * Math.ceil(gridUnit * 2.5 / 2);
panel.addWidget("org.kde.plasma.kickoff");
panel.addWidget("org.kde.plasma.icontasks");
panel.addWidget("org.kde.plasma.marginsseparator");
// (A new tray takes in every part that offers itself, ours too. Named here,
// it takes these; and told it knows ours already, it leaves that out.)
const tray = panel.addWidget("org.kde.plasma.systemtray");
tray.currentConfigGroup = ["General"];
tray.writeConfig("extraItems", ["org.kde.plasma.notifications", "org.kde.plasma.volume", "org.kde.plasma.networkmanagement", "org.kde.plasma.battery", "org.kde.plasma.bluetooth", "org.kde.plasma.brightness", "org.kde.plasma.devicenotifier", "org.kde.plasma.clipboard"]);
tray.writeConfig("knownItems", ["com.tlonix.notices"]);
tray.reloadConfig();
panel.addWidget("org.kde.plasma.digitalclock");

for (const desktop of desktopsForActivity(currentActivity())) {
    desktop.wallpaperPlugin = "org.kde.color";
    desktop.currentConfigGroup = ["Wallpaper", "org.kde.color", "General"];
    desktop.writeConfig("Color", "11,11,14");
}
