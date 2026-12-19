// Plasma wrapper for Tlonix Sky. Holds still when animations are turned off in
// System Settings (Kirigami's durations drop to 0), as reduced motion asks.
import QtQuick
import org.kde.plasma.plasmoid
import org.kde.kirigami as Kirigami

WallpaperItem {
    id: root

    Place { id: place }
    readonly property bool auto: root.configuration.AutoLocation
    // A place given in the settings always counts; one taken from the time
    // zone only if that zone names a city.
    readonly property bool placed: !auto || place.known
    function tenth(v) { return Math.round(v * 10) / 10; }

    Sky {
        anchors.fill: parent
        visible: root.placed
        animate: Kirigami.Units.longDuration > 1
        lat: root.auto ? place.latitude : root.tenth(Math.max(-90, Math.min(90, root.configuration.Latitude)))
        lon: root.auto ? place.longitude : root.tenth(Math.max(-180, Math.min(180, root.configuration.Longitude)))
        weather: root.configuration.Weather && root.placed
        world: root.configuration.World
        quality: root.configuration.Quality
    }
    NoPlace {
        anchors.fill: parent
        visible: !root.placed
        zone: place.zone
    }
}
