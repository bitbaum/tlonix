// A button that is a sign: play, pause, next, back. Drawn, so it is sharp at
// every size and in our colours.
import QtQuick
import QtQuick.Shapes

Item {
    id: sign
    property string sign: "play"
    property string says: ""
    property color light: brand.ink
    property bool ring: false
    signal pressed()

    Brand { id: brand }
    activeFocusOnTab: enabled
    opacity: enabled ? 1 : 0.3
    Accessible.role: Accessible.Button
    Accessible.name: says
    Accessible.onPressAction: pressed()
    Keys.onPressed: event => {
        if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) { pressed(); event.accepted = true; }
    }

    Rectangle {
        anchors.fill: parent
        radius: width / 2
        color: area.containsMouse || sign.activeFocus ? brand.touch : "transparent"
        border.width: sign.ring || sign.activeFocus ? 1 : 0
        border.color: sign.activeFocus ? brand.accent : brand.lineStrong
    }
    Shape {
        id: shape
        anchors.centerIn: parent
        // Drawn on a square of 24.
        width: 24; height: 24
        scale: sign.width / 24 * 0.62
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeWidth: -1
            fillColor: sign.light
            PathSvg {
                path: sign.sign === "pause" ? "M6 4h4v16h-4z M14 4h4v16h-4z"
                    : sign.sign === "next" ? "M5 4l11 8l-11 8z M17 4h2.5v16h-2.5z"
                    : sign.sign === "back" ? "M19 4l-11 8l11 8z M4.5 4h2.5v16h-2.5z"
                    : "M7 3.5l13 8.5l-13 8.5z"
            }
        }
    }
    MouseArea {
        id: area
        anchors.fill: parent
        anchors.margins: -Math.max(0, (brand.finger - sign.width) / 2)
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: sign.pressed()
    }
}
