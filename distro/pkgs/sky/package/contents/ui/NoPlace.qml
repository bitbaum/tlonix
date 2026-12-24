// Shown instead of the sky when there is no place to draw it for. A sky for
// a made-up place would look right and be wrong, so none is drawn.
import QtQuick
import "words.js" as Words

Rectangle {
    id: none
    color: "#0b0d12"
    property string zone: ""
    property real letters: 1    // how much larger than usual this person reads

    Image {
        readonly property real size: Math.min(none.width, none.height) * 0.11
        width: size; height: size
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -none.height * 0.06
        source: "../art/emblem.svg"
        sourceSize: Qt.size(size * 2, size * 2)
        opacity: 0.4
        smooth: true
    }
    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.top: parent.verticalCenter
        anchors.topMargin: none.height * 0.06
        width: Math.min(none.width * 0.7, 640 * none.letters)
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        color: "#a4a4ae"
        font.pixelSize: Math.max(13 * none.letters, none.height * 0.016)
        lineHeight: 1.35
        text: (none.zone ? Words.t("This computer’s time zone ({zone}) names no city, so the sky has no place to be drawn for.", { zone: none.zone })
                         : Words.t("This desktop does not say which time zone it is in, so the sky has no place to be drawn for."))
              + "\n" + Words.t("Right-click the desktop, choose “Desktop and Wallpaper”, and give it a place.")
    }
}
