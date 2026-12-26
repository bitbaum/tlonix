// How loud, how bright, and what is on or off. What this computer does not have is not there.
import QtQuick
import "shared"
import "words.js" as Words

Column {
    id: switches
    required property var bar
    required property real gap
    property bool tight: false
    readonly property var here: bar.here
    readonly property var lights: here.light && here.light.there ? here.light.list : []
    readonly property bool sounds: !!here.sound && here.sound.there
    spacing: gap
    visible: sounds || lights.length > 0 || tiles.visibleChildren.length > 0
    Brand { id: brand }

    Rectangle { width: parent.width; height: 1; color: brand.line }
    // What each is called stands in one column. (Each line is a finger high where two are not on a low screen.)
    Column {
        id: lines
        width: parent.width
        spacing: Math.max(0, brand.finger - brand.px(28))
        visible: switches.sounds || switches.lights.length > 0
        readonly property real column: { let w = 0; for (const c of children) if (c.wide !== undefined) w = Math.max(w, c.wide); return Math.min(width * 0.4, w + brand.px(14)); }
        component Line: Item {
            id: line
            property alias name: called.text
            property alias at: slide.at
            property alias off: slide.off
            property string says: name
            readonly property real wide: called.implicitWidth
            signal pulled(real part)
            width: lines.width
            height: slide.height
            Text { id: called; width: lines.column - brand.px(12); anchors.verticalCenter: parent.verticalCenter; elide: Text.ElideRight; textFormat: Text.PlainText; color: brand.inkSoft; font.family: brand.sans; font.pixelSize: brand.px(13) }
            Slide { id: slide; x: lines.column; width: parent.width - x; says: line.says; onPulled: part => line.pulled(part) }
        }
        Line { visible: switches.sounds; name: Words.t("Sound"); at: switches.sounds ? switches.here.sound.at : 0; off: switches.sounds && switches.here.sound.muted; onPulled: part => switches.here.sound.set(part) }
        Repeater {
            model: switches.lights
            Line {
                required property var modelData
                // One screen is "Light"; of several each says which.
                name: switches.lights.length > 1 && modelData.name ? modelData.name : Words.t("Light")
                says: Words.t("Light") + ", " + modelData.name
                at: modelData.at
                onPulled: part => modelData.set(part)
            }
        }
    }
    Grid {
        id: tiles
        width: parent.width
        columns: 2
        spacing: brand.px(8)
        readonly property real one: (width - spacing) / 2
        Tile { width: tiles.one; visible: !!switches.here.wifi && switches.here.wifi.there; name: Words.t("Wi-Fi"); on: visible && switches.here.wifi.on; says: !on ? Words.t("Off") : switches.here.wifi.name || Words.t("On"); onPressed: switches.here.wifi.set(!on) }
        Tile { width: tiles.one; visible: !!switches.here.bluetooth && switches.here.bluetooth.there; name: "Bluetooth"; on: visible && switches.here.bluetooth.on; says: !on ? Words.t("Off") : switches.here.bluetooth.name || Words.t("On"); onPressed: switches.here.bluetooth.set(!on) }
        Tile { width: tiles.one; visible: !!switches.here.told && switches.here.told.there; name: Words.t("Quiet"); on: visible && switches.here.told.quiet; says: !on ? Words.t("Off") : switches.here.told.until.getTime() - Date.now() > 172800000 ? Words.t("On") : Words.t("until {time}", { time: Shared.time(switches.here.told.until) }); onPressed: switches.here.told.set(!on) }
        Tile { width: tiles.one; visible: switches.here.reach.length > 0; name: Words.t("Helpers"); on: visible && switches.here.reach !== "open"; says: switches.here.reach === "open" ? Words.t("Helpers: open") : switches.here.reach === "protected" ? Words.t("Protected") : Words.t("Locked"); onPressed: switches.bar.chooseReach() }
    }
}
