// A word that can be pressed, with room for a finger around it: its neighbours
// in a row are fourteen away or more, and rows forty-four from middle to middle.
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
    font.pixelSize: brand.px(12)
    width: Math.max(implicitWidth, brand.finger - 14)
    horizontalAlignment: implicitWidth < brand.finger - 14 ? Text.AlignHCenter : Text.AlignLeft
    verticalAlignment: Text.AlignVCenter
    activeFocusOnTab: true
    Accessible.role: Accessible.Button
    Accessible.name: says
    Accessible.onPressAction: pressed()
    Keys.onReturnPressed: pressed()
    Keys.onEnterPressed: pressed()
    Keys.onSpacePressed: pressed()
    MouseArea {
        id: area
        anchors.centerIn: parent
        width: Math.max(parent.width + 14, brand.finger)
        height: Math.max(parent.height, brand.finger)
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onClicked: word.pressed()
    }
}
