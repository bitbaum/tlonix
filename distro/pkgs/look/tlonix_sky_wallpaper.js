// Run by Plasma once for each user (it remembers, in plasmashellrc): make the
// Tlonix Sky the wallpaper of every desktop that still shows Plasma's default.
// A desktop whose owner chose a picture, or another kind of wallpaper, is left
// as it is.
const all = desktops();
for (let i = 0; i < all.length; i++) {
    const d = all[i];
    if (d.wallpaperPlugin !== "org.kde.image") continue;
    d.currentConfigGroup = ["Wallpaper", "org.kde.image", "General"];
    if (d.readConfig("Image", "") !== "") continue;
    d.wallpaperPlugin = "com.tlonix.sky";
}
