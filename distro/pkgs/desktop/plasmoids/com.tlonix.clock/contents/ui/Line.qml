// One line to type in; it says when Enter was pressed.
import QtQuick

Rectangle {
    id: line
    property alias text: field.text
    property string asks: ""
    signal entered(string words)
    Brand { id: brand }
    height: 32
    radius: 16
    color: brand.touch
    border.width: 1
    border.color: field.activeFocus ? brand.accent : brand.line
    Text {
        anchors { left: parent.left; leftMargin: 14; verticalCenter: parent.verticalCenter }
        visible: field.text.length === 0
        text: line.asks
        color: brand.inkFaint
        font.family: brand.sans
        font.pixelSize: 12
    }
    TextInput {
        id: field
        anchors { fill: parent; leftMargin: 14; rightMargin: 14 }
        verticalAlignment: TextInput.AlignVCenter
        clip: true
        color: brand.ink
        selectionColor: brand.accent
        selectedTextColor: brand.ground
        font.family: brand.sans
        font.pixelSize: 12
        activeFocusOnTab: true
        // At either end of the words an arrow would go on to the month.
        Keys.onLeftPressed: event => { event.accepted = cursorPosition === 0; }
        Keys.onRightPressed: event => { event.accepted = cursorPosition === length; }
        Accessible.name: line.asks
        onAccepted: line.entered(text)
    }
}
