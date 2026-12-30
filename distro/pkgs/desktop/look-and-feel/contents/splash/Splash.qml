// What is shown while Plasma starts: the night's ground, the emblem, the
// name as it is drawn. The emblem turns once in twenty-four seconds, and
// only while the desktop is being made ready; it stands still where motion
// is switched off.
import QtQuick
import org.kde.kirigami as Kirigami

Rectangle {
    id: root
    color: "#0b0b0e"

    property int stage
    onStageChanged: {
        if (stage == 2) {
            intro.running = true;
        }
    }

    Item {
        id: content
        anchors.fill: parent
        opacity: 0

        Image {
            id: emblem
            // Nine units, or more where the screen has room for it: the same
            // share of a small laptop, a large monitor and a television.
            readonly property real size: Math.max(Kirigami.Units.gridUnit * 9, Math.min(parent.width, parent.height) * 0.15)
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height / 2 - size * 0.85
            width: size
            height: size
            // (512 pixels as they are, reduced here: a sourceSize would count
            // in the screen's units and be soft on a dense one.)
            mipmap: true
            asynchronous: true
            source: "images/emblem.png"
            RotationAnimator on rotation {
                from: 0
                to: 360
                duration: 24000
                loops: Animation.Infinite
                running: Kirigami.Units.longDuration > 1
            }
        }
        Image {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: emblem.bottom
            anchors.topMargin: emblem.size * 0.22
            width: emblem.size * 1.22
            fillMode: Image.PreserveAspectFit
            mipmap: true
            asynchronous: true
            source: "images/wordmark.png"
        }
    }

    OpacityAnimator {
        id: intro
        running: false
        target: content
        from: 0
        to: 1
        duration: Kirigami.Units.veryLongDuration * 2
        easing.type: Easing.InOutQuad
    }
}
