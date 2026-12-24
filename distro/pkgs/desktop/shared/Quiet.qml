// A word that can be pressed, said quietly: what the login and the locked
// screen offer besides the way in. The keyboard reaches it with Tab, a finger
// hits it (it has room of its own at each side, so words stand next to each
// other without a gap), and the word itself stays as small as it is. The
// launcher, the notices and what plays say theirs with it as well.
import QtQuick

Item {
    id: quiet
    property alias text: word.text
    property real size: 14
    property real reach: brand.px(13)
    property color light: brand.inkSoft
    property color lit: brand.ink
    // How far the word stands below the middle of what can be pressed.
    property alias lower: word.anchors.verticalCenterOffset
    // How far the word ends before the side of what can be pressed.
    readonly property real side: (width - word.width) / 2
    // How far the word ends above the bottom of what can be pressed.
    readonly property real drop: (height - word.implicitHeight) / 2
    signal clicked()

    Brand { id: brand }
    implicitWidth: Math.max(brand.finger, Math.ceil(word.implicitWidth) + reach * 2)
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
        width: Math.min(implicitWidth, quiet.width - quiet.reach * 2)
        elide: Text.ElideRight
        textFormat: Text.PlainText
        color: area.containsMouse || quiet.activeFocus ? quiet.lit : quiet.light
        font.family: brand.sans
        font.pixelSize: brand.px(quiet.size)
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
