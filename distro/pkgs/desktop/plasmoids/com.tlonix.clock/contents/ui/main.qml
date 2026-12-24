// The time in the bar, and behind it the month, the weather, alarms, timers
// and other cities. Only the time runs while the panel is closed. An alarm is
// kept and rung by KClock's own service, so it rings with the bar gone too.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.clock as PlasmaClock
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasma5support as P5Support
import org.kde.plasma.plasmoid
import "shared"

PlasmoidItem {
    id: root

    readonly property date now: here.dateTime
    readonly property string zone: here.timeZone
    PlasmaClock.Clock { id: here }
    onZoneChanged: { Date.timeZoneUpdated(); Shared.zone = zone; }

    // ── one set of settings for all bars ────────────────────────────────────
    // Plasma's scripts and Virgil write into one clock; the others follow.
    readonly property var mine: Plasmoid.configuration
    Component.onCompleted: { Shared.zone = zone; Shared.join(mine); Shared.alarms.look(); }
    Component.onDestruction: Shared.leave(mine)
    Instantiator {
        model: Shared.keys
        delegate: QtObject {
            required property string modelData
            readonly property string value: JSON.stringify(root.mine[modelData])
            onValueChanged: if (Shared.kept.indexOf(root.mine) >= 0) Shared.set(modelData, root.mine[modelData])
        }
    }

    onExpandedChanged: { Shared.open = root.expanded; if (root.expanded) Shared.opened(); }
    // The room a panel has on this screen, above or beside the bar.
    readonly property real room: {
        const r = Plasmoid.containment ? Plasmoid.containment.availableScreenRect : null;
        return r && r.height > 0 ? r.height - 32 : 700;
    }

    Plasmoid.icon: "preferences-system-time"
    Plasmoid.title: "Clock"
    toolTipMainText: now.toLocaleDateString(Qt.locale(), Locale.LongFormat)
    toolTipSubText: zone.replace(/_/g, " ")

    Brand { id: brand }

    preferredRepresentation: compactRepresentation
    compactRepresentation: MouseArea {
        id: face
        readonly property bool upright: Plasmoid.formFactor === PlasmaCore.Types.Vertical
        // Fourteen pixels in a bar of forty-four, more in a taller one or with larger text.
        readonly property real least: 14 * Kirigami.Theme.defaultFont.pixelSize / 13
        readonly property real size: Math.round(upright ? Math.min(width * 0.36, least * 1.6) : Math.min(height * 0.62, Math.max(least, height * 0.32)))
        readonly property bool stacked: upright || size * 2.2 <= height
        // Plasma's style may be a light one: the bar's own colour, then.
        readonly property color ink: Shared.alarms.rings ? brand.accent : Kirigami.Theme.textColor
        Layout.minimumWidth: upright ? 0 : lines.implicitWidth + 20
        Layout.preferredWidth: upright ? -1 : Layout.minimumWidth
        Layout.maximumWidth: upright ? Infinity : Layout.minimumWidth
        Layout.minimumHeight: upright ? lines.implicitHeight + 14 : 0
        Layout.preferredHeight: upright ? Layout.minimumHeight : -1
        Layout.maximumHeight: upright ? Layout.minimumHeight : Infinity
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        Accessible.role: Accessible.Button
        Accessible.name: "Clock: " + time.text + ", " + date.text + (Shared.alarms.rings ? ", an alarm rings" : "")
        Accessible.onPressAction: root.expanded = !root.expanded
        onClicked: root.expanded = !root.expanded
        Grid {
            id: lines
            anchors.centerIn: parent
            columns: face.stacked ? 1 : 2
            columnSpacing: 8
            horizontalItemAlignment: Grid.AlignHCenter
            verticalItemAlignment: Grid.AlignVCenter
            Text {
                id: time
                width: face.upright ? face.width - 6 : implicitWidth
                horizontalAlignment: Text.AlignHCenter
                text: Shared.time(root.now)
                color: face.ink
                font.family: brand.sans
                font.pixelSize: face.size
                font.features: ({ "tnum": 1 })
                fontSizeMode: face.upright ? Text.HorizontalFit : Text.FixedSize
                minimumPixelSize: 7
                maximumLineCount: 1
            }
            Text {
                id: date
                width: face.upright ? face.width - 6 : implicitWidth
                horizontalAlignment: Text.AlignHCenter
                text: root.now.toLocaleDateString(Qt.locale(), face.upright ? "d MMM" : Qt.locale().dateFormat(Locale.ShortFormat))
                color: face.ink
                opacity: face.containsMouse || root.expanded ? 1 : 0.72
                font.family: brand.sans
                font.pixelSize: Math.round(face.size * 0.78)
                font.features: ({ "tnum": 1 })
                fontSizeMode: face.upright ? Text.HorizontalFit : Text.FixedSize
                minimumPixelSize: 7
                maximumLineCount: 1
            }
        }
    }

    fullRepresentation: Panel { bar: root }

    P5Support.DataSource { id: shell; engine: "executable"; onNewData: source => disconnectSource(source) }
    function openApp() { shell.connectSource("systemd-run --user --collect --quiet kclock"); expanded = false; }
    Plasmoid.contextualActions: [
        PlasmaCore.Action {
            text: "24-hour time"
            checkable: true
            checked: Shared.twentyFour
            onTriggered: Shared.set("hours", Shared.twentyFour ? "12" : "24")
        },
        PlasmaCore.Action {
            text: "Open the clock app"
            icon.name: "org.kde.kclock"
            visible: Shared.alarms.there
            onTriggered: root.openApp()
        }
    ]
}
