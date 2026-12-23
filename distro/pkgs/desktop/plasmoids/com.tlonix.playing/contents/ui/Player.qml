// The small window over the bar: the picture, what it is, back, pause, next,
// how far it is, and the way to the program itself.
import QtQuick
import QtQuick.Layouts
import org.kde.plasma.private.mpris as Mpris

Item {
    id: panel
    required property var bar
    required property var programs
    readonly property var player: bar.player
    readonly property real length: player ? player.length : 0
    property real at: 0

    Brand { id: brand }
    Layout.preferredWidth: 360
    Layout.minimumWidth: 360
    Layout.maximumWidth: 360
    Layout.preferredHeight: column.implicitHeight + 40
    Layout.minimumHeight: Layout.preferredHeight
    Layout.maximumHeight: Layout.preferredHeight

    function time(us) {
        const s = Math.max(0, Math.floor(us / 1000000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
        const two = n => (n < 10 ? "0" : "") + n;
        return (h > 0 ? h + ":" + two(m) : m) + ":" + two(s % 60);
    }
    Timer {
        interval: 1000
        running: panel.bar.expanded && panel.player !== null && panel.length > 0
        repeat: true
        triggeredOnStart: true
        onTriggered: { panel.player.updatePosition(); if (!line.held) panel.at = panel.player.position; }
    }
    focus: true
    Keys.onSpacePressed: bar.toggle()
    Keys.onRightPressed: bar.next()
    Keys.onLeftPressed: bar.back()
    Keys.onReturnPressed: bar.open()
    Keys.onEnterPressed: bar.open()

    Column {
        id: column
        x: 20; y: 20
        width: parent.width - 40
        spacing: 18

        Row {
            width: parent.width
            spacing: 16
            Rectangle {
                width: 76; height: 76
                radius: 8
                color: "#1b1b21"
                border.width: 1
                border.color: brand.line
                clip: true
                Moon { anchors.centerIn: parent; width: 30; height: 30; lit: panel.length > 0 ? panel.at / panel.length : 0.5; visible: art.status !== Image.Ready }
                Image {
                    id: art
                    anchors { fill: parent; margins: 1 }
                    // Only a picture that is already on this computer: showing
                    // what plays asks nobody on the network for anything.
                    source: panel.player && /^file:/.test(panel.player.artUrl) ? panel.player.artUrl : ""
                    fillMode: Image.PreserveAspectCrop
                    asynchronous: true
                    sourceSize: Qt.size(152, 152)
                }
            }
            Column {
                width: parent.width - 92
                anchors.verticalCenter: parent.verticalCenter
                spacing: 4
                Text {
                    width: parent.width
                    text: panel.bar.title || panel.bar.who
                    textFormat: Text.PlainText
                    wrapMode: Text.Wrap
                    maximumLineCount: 2
                    elide: Text.ElideRight
                    color: brand.ink
                    font.family: brand.serif
                    font.pixelSize: 22
                    lineHeight: 0.95
                }
                Text {
                    width: parent.width
                    visible: text.length > 0
                    text: panel.bar.by
                    textFormat: Text.PlainText
                    elide: Text.ElideRight
                    color: brand.inkSoft
                    font.family: brand.sans
                    font.pixelSize: 13
                }
            }
        }

        // How far it is. A press on the line goes there, where the program allows it.
        Column {
            width: parent.width
            visible: panel.length > 0
            spacing: 2
            Item {
                id: line
                width: parent.width
                height: 20
                readonly property bool held: grip.pressed
                readonly property real part: panel.length > 0 ? Math.max(0, Math.min(1, panel.at / panel.length)) : 0
                Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 2; radius: 1; color: brand.lineStrong }
                Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width * line.part; height: 2; radius: 1; color: brand.accent }
                Rectangle {
                    visible: grip.enabled
                    anchors.verticalCenter: parent.verticalCenter
                    x: (parent.width - width) * line.part
                    width: 10; height: 10; radius: 5
                    color: brand.accent
                }
                MouseArea {
                    id: grip
                    anchors.fill: parent
                    enabled: panel.player !== null && panel.player.canSeek
                    cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                    function to(x) { panel.at = Math.max(0, Math.min(1, x / width)) * panel.length; }
                    onPressed: mouse => to(mouse.x)
                    onPositionChanged: mouse => to(mouse.x)
                    onReleased: panel.player.position = panel.at
                }
            }
            Item {
                width: parent.width
                height: 14
                Text { text: panel.time(panel.at); color: brand.inkFaint; font.family: brand.sans; font.pixelSize: 11; font.features: ({ "tnum": 1 }) }
                Text { anchors.right: parent.right; text: panel.time(panel.length); color: brand.inkFaint; font.family: brand.sans; font.pixelSize: 11; font.features: ({ "tnum": 1 }) }
            }
        }

        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            spacing: 22
            Sign { anchors.verticalCenter: parent.verticalCenter; width: 36; height: 36; sign: "back"; says: "Back"; enabled: panel.player !== null && panel.player.canGoPrevious; onPressed: panel.bar.back() }
            Sign { width: 48; height: 48; ring: true; light: brand.accent; sign: panel.bar.playing ? "pause" : "play"; says: panel.bar.playing ? "Pause" : "Play"; onPressed: panel.bar.toggle() }
            Sign { anchors.verticalCenter: parent.verticalCenter; width: 36; height: 36; sign: "next"; says: "Next"; enabled: panel.player !== null && panel.player.canGoNext; onPressed: panel.bar.next() }
        }

        Item {
            width: parent.width
            height: 20
            Text {
                anchors { left: parent.left; right: open.left; rightMargin: 12; verticalCenter: parent.verticalCenter }
                text: panel.bar.who
                textFormat: Text.PlainText
                elide: Text.ElideRight
                color: brand.inkFaint
                font.family: brand.sans
                font.pixelSize: 12
            }
            Text {
                id: open
                anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                visible: panel.bar.canOpen
                text: "Open"
                color: area.containsMouse ? brand.accent : brand.inkSoft
                font.family: brand.sans
                font.pixelSize: 12
                Accessible.role: Accessible.Button
                Accessible.name: "Open " + panel.bar.who
                MouseArea {
                    id: area
                    anchors { fill: parent; margins: -8 }
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: panel.bar.open()
                }
            }
        }

        // Several at once: choose whose hand this is.
        Flow {
            width: parent.width
            spacing: 8
            visible: several.count > 2 // the first is "whoever plays"
            Repeater {
                id: several
                model: panel.programs
                delegate: Rectangle {
                    id: one
                    required property int index
                    required property string identity
                    required property string desktopEntry
                    required property bool isMultiplexer
                    readonly property bool on: panel.programs.currentIndex === index
                    width: Math.min(150, name.implicitWidth + 20); height: 26
                    radius: 13
                    color: on ? brand.touch : "transparent"
                    border.width: 1
                    border.color: on ? brand.accent : brand.line
                    Text {
                        id: name
                        anchors { left: parent.left; right: parent.right; margins: 10; verticalCenter: parent.verticalCenter }
                        text: one.isMultiplexer ? "Whoever plays" : panel.bar.called(one.identity, one.desktopEntry, 0)
                        textFormat: Text.PlainText
                        elide: Text.ElideRight
                        color: one.on ? brand.ink : brand.inkSoft
                        font.family: brand.sans
                        font.pixelSize: 12
                    }
                    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: panel.programs.currentIndex = one.index }
                }
            }
        }
    }
}
