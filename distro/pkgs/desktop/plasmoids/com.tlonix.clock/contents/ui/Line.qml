// One line to type in; it says when Enter was pressed.
import QtQuick

Rectangle {
    id: line
    property alias text: field.text
    property string asks: ""
    property string says: asks      // for who cannot see it
    signal entered(string words)
    Brand { id: brand }
    height: brand.px(32)
    radius: height / 2
    color: brand.touch
    border.width: 1
    border.color: field.activeFocus ? brand.accent : brand.line
    Text {
        anchors { fill: parent; leftMargin: brand.px(12); rightMargin: brand.px(12) }
        verticalAlignment: Text.AlignVCenter
        visible: field.text.length === 0
        text: line.asks
        color: brand.inkFaint
        font.family: brand.sans
        font.pixelSize: brand.px(12)
        fontSizeMode: Text.HorizontalFit
        minimumPixelSize: brand.px(9)
    }
    // A finger may land a little beside it.
    MouseArea {
        anchors.centerIn: parent
        width: parent.width
        height: Math.max(parent.height, brand.finger)
        cursorShape: Qt.IBeamCursor
        onClicked: field.forceActiveFocus()
    }
    TextInput {
        id: field
        anchors { fill: parent; leftMargin: brand.px(12); rightMargin: brand.px(12) }
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        color: brand.ink
        selectionColor: brand.accent
        selectedTextColor: brand.ground
        font.family: brand.sans
        font.pixelSize: brand.px(12)
        activeFocusOnTab: true
        // At either end of the words an arrow would go on to the month.
        Keys.onLeftPressed: event => { event.accepted = cursorPosition === 0; }
        Keys.onRightPressed: event => { event.accepted = cursorPosition === length; }
        Accessible.name: line.says
        onAccepted: line.entered(text)
    }
}
