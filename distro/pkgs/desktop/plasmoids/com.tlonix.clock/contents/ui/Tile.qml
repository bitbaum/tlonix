// Something that is on or off, and what it says of itself.
import QtQuick

Rectangle {
    id: tile
    property string name: ""
    property string says: ""
    property bool on: false
    signal pressed()
    Brand { id: brand }
    implicitHeight: Math.max(brand.finger, words.implicitHeight + brand.px(16))
    radius: brand.px(11)
    color: on ? Qt.alpha(brand.accent, 0.08) : area.containsMouse ? brand.touch : "transparent"
    border.width: 1
    border.color: activeFocus ? brand.accent : on ? Qt.alpha(brand.accent, 0.5) : brand.line
    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: name + ", " + says
    Accessible.onPressAction: pressed()
    Keys.onReturnPressed: pressed()
    Keys.onEnterPressed: pressed()
    Keys.onSpacePressed: pressed()
    Column {
        id: words
        x: brand.px(12)
        width: parent.width - 2 * x
        anchors.verticalCenter: parent.verticalCenter
        Text { width: parent.width; elide: Text.ElideRight; text: tile.name; textFormat: Text.PlainText; color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(13) }
        Text { width: parent.width; elide: Text.ElideRight; text: tile.says; textFormat: Text.PlainText; color: brand.inkSoft; font.family: brand.sans; font.pixelSize: brand.px(12) }
    }
    MouseArea { id: area; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: tile.pressed() }
}
