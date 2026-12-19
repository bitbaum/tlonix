// What is shown while Tlonix is written to the disk: the emblem, turning
// slowly, and one plain sentence at a time. Each sentence is something a
// check of this repository tests.
import QtQuick 2.0;
import calamares.slideshow 1.0;

Presentation
{
    id: presentation

    readonly property var lines: [
        "The sky on your desktop is the real one: the Sun, the Moon and the stars where they are over the place you chose.",
        "Every change to this computer is kept. If one goes wrong, the one before it is in the menu the computer starts with.",
        "Virgil, the guide, opens with Meta+Space.",
        "If you left the box ticked, your disk is encrypted. The computer asks for the passphrase each time it starts."
    ]
    property int line: 0

    Timer {
        interval: 20000
        running: presentation.activatedInCalamares
        repeat: true
        onTriggered: presentation.line = (presentation.line + 1) % presentation.lines.length
    }

    // A turn a minute, in steps: little to draw, on any graphics card or none.
    Timer {
        interval: 100
        running: presentation.activatedInCalamares
        repeat: true
        onTriggered: emblem.rotation = (emblem.rotation + 0.6) % 360
    }

    Rectangle {
        anchors.fill: parent
        color: "#0b0d12"

        Image {
            id: emblem
            source: "emblem.svg"
            readonly property real size: Math.min(parent.width, parent.height) * 0.32
            width: size; height: size
            sourceSize: Qt.size(size * 2, size * 2)
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: -parent.height * 0.17
            opacity: 0.85
            smooth: true
        }

        // The name as a logo.
        Image {
            id: wordmark
            source: "wordmark.png"
            width: emblem.width * 0.9
            fillMode: Image.PreserveAspectFit
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: emblem.bottom
            anchors.topMargin: parent.height * 0.05
            opacity: 0.85
            smooth: true
        }

        Text {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: wordmark.bottom
            anchors.topMargin: parent.height * 0.07
            width: Math.min(parent.width * 0.8, 620)
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.WordWrap
            color: "#ece8df"
            font.pixelSize: 17
            lineHeight: 1.35
            text: presentation.lines[presentation.line]
        }
    }

    function onActivate() { }
    function onLeave() { }
}
