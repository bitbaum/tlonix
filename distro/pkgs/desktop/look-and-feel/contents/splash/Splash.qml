// What is shown while Plasma starts: the night's ground, the emblem, the
// name as it is drawn. The emblem turns once in twenty-four seconds, and
// only while the desktop is being made ready; it stands still where motion
// is switched off.
import QtQuick
import org.kde.kirigami as Kirigami

Rectangle {
    id: root
    color: "#0b0d12"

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
            readonly property real size: Kirigami.Units.gridUnit * 9
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height / 2 - size * 0.85
            width: size
            height: size
            sourceSize.width: size
            sourceSize.height: size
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
            anchors.topMargin: Kirigami.Units.gridUnit * 2
            width: Kirigami.Units.gridUnit * 11
            fillMode: Image.PreserveAspectFit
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
