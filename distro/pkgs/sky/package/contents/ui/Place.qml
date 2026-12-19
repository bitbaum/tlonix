// Where the sky is, when nobody said. Nobody is asked and nothing is looked up
// on the network: the place is the city the system's time zone is named after
// (zones.js, built from the tz database: every zone that names a place),
// rounded to 0.1 degree.
//
// A zone that names no city (UTC), or a desktop that does not say which zone
// it is in, gives no place at all: `known` is false and nothing is guessed.
// The wallpaper then says so instead of drawing somebody else's sky.
import QtQuick
import "zones.js" as Zones

QtObject {
    id: place

    // Set by hand ("Europe/Lisbon") to skip the detection; previews do.
    property string zone: ""
    readonly property var city: Zones.ZONES[zone] || null
    readonly property bool known: city !== null
    readonly property real latitude: known ? city[0] : 0
    readonly property real longitude: known ? city[1] : 0

    // The desktop knows the zone's name; QML's own Date does not. Plasma's
    // clock module says it. Where that module is missing, the place stays
    // unknown until it is given in the wallpaper's settings.
    property QtObject clock: null
    function detect() {
        if (zone) return;
        try {
            clock = Qt.createQmlObject("import org.kde.plasma.clock\nClock {}", place, "PlaceClock");
            zone = Qt.binding(() => String(clock.timeZone || ""));
        } catch (e) {
            console.info("Tlonix Sky: this desktop does not say which time zone it is in; give a place in the wallpaper's settings");
        }
    }
    Component.onCompleted: detect()
}
