// A word that can be pressed.
import QtQuick

Text {
    id: word
    property bool on: false
    property string says: text
    signal pressed()
    Brand { id: brand }
    color: !enabled ? brand.inkFaint : area.containsMouse || activeFocus ? brand.accent : on ? brand.ink : brand.inkSoft
    textFormat: Text.PlainText
    font.family: brand.sans
    font.pixelSize: 12
    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: says
    Accessible.onPressAction: pressed()
    Keys.onReturnPressed: pressed()
    Keys.onEnterPressed: pressed()
    Keys.onSpacePressed: pressed()
    MouseArea {
        id: area
        anchors { fill: parent; margins: -7 }
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: word.pressed()
    }
}
