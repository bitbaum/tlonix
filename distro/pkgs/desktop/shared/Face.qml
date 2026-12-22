// The hour and the day, as both the locked screen and the login show them:
// large, in the serif, at the lower left, so the sky keeps the middle.
import QtQuick

Column {
    id: face
    property var now: new Date()
    property real unit: 900
    Brand { id: brand }
    spacing: 0

    Timer {
        interval: 1000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: face.now = new Date()
    }
    Text {
        text: Qt.formatTime(face.now, "HH:mm")
        color: brand.ink
        font.family: brand.serif
        font.weight: Font.Light
        font.pixelSize: Math.max(96, Math.min(200, face.unit * 0.17))
        font.letterSpacing: -1
        // The serif's figures reach below the line; they are given the room.
        bottomPadding: font.pixelSize * 0.06
    }
    Text {
        text: Qt.formatDate(face.now, "dddd, d MMMM")
        color: brand.inkSoft
        font.family: brand.serif
        font.italic: true
        font.pixelSize: Math.max(22, Math.min(34, face.unit * 0.032))
    }
}
