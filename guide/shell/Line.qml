// What line.py draws. Two surfaces: the picture, which no click and no key
// ever reaches, and the hand, one invisible pixel that has the keyboard while
// the speaking key is held (its repeats would be typed into the program in
// front, once Meta is let go before Space).
import QtQuick
import QtQml
import org.kde.layershell as LayerShell

QtObject {
    id: line

    property bool show: false
    property string words: ""
    property string tone: "wait"
    property string note: ""
    property int so: 0
    property real level: 0
    property bool hold: false
    property bool thinking: false
    property bool still: false
    property real grown: 1

    // Every size and time in one place.
    readonly property real wide: 720 * grown
    readonly property real letters: 44 * grown
    readonly property real star: 20 * grown
    readonly property real gap: 30 * grown
    readonly property int come: still ? 0 : 160
    readonly property int go: still ? 0 : 500
    readonly property int turn: still ? 0 : 240
    readonly property color white: "#ededf0"
    readonly property color gold: "#e8c07a"
    readonly property color quiet: "#c4c4cc"
    readonly property color unsure: "#8b8b95"

    property var picture: Window {
        id: pic
        height: 560 * line.grown // three lines of what was said, seven of the answer
        color: "transparent"
        visible: line.show || all.opacity > 0
        flags: Qt.FramelessWindowHint | Qt.WindowTransparentForInput
        LayerShell.Window.scope: "virgil-line"
        LayerShell.Window.layer: LayerShell.Window.LayerOverlay
        LayerShell.Window.anchors: LayerShell.Window.AnchorBottom | LayerShell.Window.AnchorLeft | LayerShell.Window.AnchorRight
        LayerShell.Window.exclusionZone: 0
        LayerShell.Window.keyboardInteractivity: LayerShell.Window.KeyboardInteractivityNone

        Item {
            id: all
            anchors.fill: parent
            opacity: line.show ? 1 : 0
            Behavior on opacity {
                NumberAnimation {
                    duration: line.show ? line.come : line.go
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: [0.2, 0.7, 0.1, 1, 1, 1]
                }
            }

            BorderImage {
                source: "image://line/pool"
                border { left: 110; right: 110; top: 110; bottom: 110 } // EDGE in line.py
                x: spot.x - width / 2 + inner / 2
                readonly property real inner: spot.width + (said.text || note.text ? line.gap + Math.max(said.contentWidth, note.contentWidth) : 0)
                y: block.y - 115
                width: inner + 270
                height: block.height + 230 + 48 * line.grown
            }

            Item {
                id: spot
                width: line.star
                height: line.star
                x: block.x - line.gap - width / 2
                y: block.y + (line.letters * 1.18 - height) / 2

                // Filled by the first real sound: that is the moment to speak.
                Rectangle {
                    anchors.fill: parent
                    radius: width / 2
                    color: line.tone === "wait" && line.level === 0 && !line.thinking ? "transparent" : line.gold
                    border { width: 1.5; color: line.gold }
                    scale: 0.6 + 0.4 * line.level
                    Behavior on scale { NumberAnimation { duration: line.still ? 0 : 90 } }
                }
                // A ring leaves it while the words are being read.
                Rectangle {
                    id: ring
                    anchors.centerIn: parent
                    width: parent.width
                    height: width
                    radius: width / 2
                    color: "transparent"
                    border { width: 1; color: line.gold }
                    opacity: 0
                    ParallelAnimation {
                        running: line.thinking && line.show && !line.still
                        loops: Animation.Infinite
                        onRunningChanged: if (!running) ring.opacity = 0
                        NumberAnimation { target: ring; property: "scale"; from: 0.6; to: 2.6; duration: 1600; easing.type: Easing.OutCubic }
                        NumberAnimation { target: ring; property: "opacity"; from: 0.7; to: 0; duration: 1600 }
                    }
                }
            }

            Column {
                id: block
                width: Math.min(line.wide, pic.width - 120 * line.grown)
                x: Math.round((pic.width - width) / 2)
                y: pic.height - height - 48 * line.grown
                spacing: 6 * line.grown

                Text {
                    id: said
                    width: parent.width
                    height: Math.max(implicitHeight, line.letters * 1.18)
                    text: line.so > 0 ? `<font color="${line.gold}">${plain(line.words.slice(0, line.so))}</font>${plain(line.words.slice(line.so))}` : plain(line.words)
                    // What was said is only ever words, never markup.
                    function plain(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") }
                    textFormat: Text.StyledText
                    wrapMode: Text.Wrap
                    maximumLineCount: 3
                    elide: Text.ElideRight
                    color: line.tone === "gold" ? line.gold : line.tone === "grey" ? line.unsure : line.white
                    font { family: "Cormorant"; weight: Font.Medium; pixelSize: line.letters }
                    lineHeight: 1.18
                    lineHeightMode: Text.ProportionalHeight
                    Behavior on color { ColorAnimation { duration: line.turn } }
                    Accessible.role: Accessible.StaticText
                    Accessible.name: line.words
                }
                Text {
                    id: note
                    width: parent.width
                    visible: text !== ""
                    text: line.note
                    textFormat: Text.PlainText
                    wrapMode: Text.Wrap
                    maximumLineCount: 7
                    elide: Text.ElideRight
                    color: line.quiet
                    font { family: "Cormorant"; weight: Font.Medium; italic: true; pixelSize: 24 * line.grown }
                    Accessible.role: Accessible.StaticText
                    Accessible.name: text
                }
            }
        }
    }

    property var hand: Window {
        width: 1
        height: 1
        color: "transparent"
        visible: line.hold
        flags: Qt.FramelessWindowHint
        LayerShell.Window.scope: "virgil-hand"
        LayerShell.Window.layer: LayerShell.Window.LayerOverlay
        LayerShell.Window.anchors: LayerShell.Window.AnchorBottom
        LayerShell.Window.exclusionZone: -1
        LayerShell.Window.keyboardInteractivity: LayerShell.Window.KeyboardInteractivityExclusive
        Item {
            focus: true
            Keys.onPressed: e => {
                e.accepted = true
                if (e.key === Qt.Key_Escape) back.cancel()
            }
        }
    }
}
