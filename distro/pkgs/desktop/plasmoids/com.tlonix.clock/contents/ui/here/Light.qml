// How bright: each screen that can be told.
import QtQuick
import org.kde.plasma.private.brightnesscontrolplugin as Brightness

Item {
    id: light
    readonly property bool there: control.isBrightnessAvailable && screens.count > 0
    property var list: []       // { name, at, set(part) }
    Brightness.ScreenBrightnessControl { id: control; isSilent: true }
    function look() {
        const all = [];
        for (let i = 0; i < screens.count; i++) if (screens.objectAt(i)) all.push(screens.objectAt(i));
        list = all;
    }
    Instantiator {
        id: screens
        model: control.displays
        delegate: QtObject {
            required property string label
            required property string displayName
            required property int brightness
            required property int maxBrightness
            readonly property string name: label
            readonly property real at: maxBrightness > 0 ? brightness / maxBrightness : 0
            // Never quite dark: a screen nobody can read is no help in finding the way back.
            function set(part) { control.setBrightness(displayName, Math.max(1, Math.round(Math.max(0.02, part) * maxBrightness))); }
        }
        onObjectAdded: light.look()
        onObjectRemoved: Qt.callLater(light.look)
    }
}
