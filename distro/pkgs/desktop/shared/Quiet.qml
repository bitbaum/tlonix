// A word that can be pressed, said quietly: what the login and the locked
// screen offer besides the way in. The keyboard reaches it with Tab, a finger
// hits it (it has room of its own at each side, so words stand next to each
// other without a gap), and the word itself stays as small as it is.
import QtQuick

Item {
    id: quiet
    property alias text: word.text
    readonly property real reach: brand.px(13)
    // How far the word ends above the bottom of what can be pressed.
    readonly property real drop: (height - word.implicitHeight) / 2
    signal clicked()

    Brand { id: brand }
    implicitWidth: word.implicitWidth + reach * 2
    implicitHeight: Math.max(brand.finger, word.implicitHeight)

    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: text
    Accessible.onPressAction: clicked()
    Keys.onReturnPressed: clicked()
    Keys.onEnterPressed: clicked()
    Keys.onSpacePressed: clicked()

    Text {
        id: word
        anchors.centerIn: parent
        textFormat: Text.PlainText
        color: area.containsMouse || quiet.activeFocus ? brand.ink : brand.inkSoft
        font.family: brand.sans
        font.pixelSize: brand.px(14)
    }
    Rectangle {
        visible: quiet.activeFocus
        anchors.top: word.bottom
        anchors.topMargin: 3
        anchors.horizontalCenter: word.horizontalCenter
        width: word.width
        height: 1
        color: brand.accent
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: quiet.clicked()
    }
}
