// Where a password is typed, on the locked screen and at the login: one
// line, a gold edge while it has the keyboard, an arrow to go.
import QtQuick

Rectangle {
    id: field
    property alias text: input.text
    property alias input: input
    property string placeholder: "Password"
    property bool secret: true
    property bool busy: false
    signal submitted()

    Brand { id: brand }
    implicitWidth: 360
    implicitHeight: 48
    radius: 24
    color: Qt.rgba(11 / 255, 11 / 255, 14 / 255, 0.82)
    border.width: 1
    border.color: input.activeFocus ? Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.8) : Qt.rgba(237 / 255, 237 / 255, 240 / 255, 0.18)

    function take() { input.forceActiveFocus(); }
    function clear() { input.text = ""; }

    Text {
        anchors.verticalCenter: parent.verticalCenter
        anchors.left: parent.left
        anchors.leftMargin: 20
        visible: input.text.length === 0
        text: field.placeholder
        color: brand.inkFaint
        font.family: brand.sans
        font.pixelSize: 15
    }
    TextInput {
        id: input
        anchors.fill: parent
        anchors.leftMargin: 20
        anchors.rightMargin: 52
        verticalAlignment: TextInput.AlignVCenter
        focus: true
        enabled: !field.busy
        echoMode: field.secret ? TextInput.Password : TextInput.Normal
        passwordCharacter: "•"
        color: brand.ink
        selectionColor: Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.35)
        selectedTextColor: brand.ink
        font.family: brand.sans
        font.pixelSize: 15
        clip: true
        onAccepted: field.submitted()
    }
    Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        anchors.right: parent.right
        anchors.rightMargin: 6
        width: 36
        height: 36
        radius: 18
        color: field.busy ? Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.45) : go.containsMouse ? Qt.lighter(brand.accent, 1.08) : brand.accent
        visible: input.text.length > 0
        Text {
            anchors.centerIn: parent
            text: "→"
            color: brand.ground
            font.family: brand.sans
            font.pixelSize: 17
            font.weight: Font.DemiBold
        }
        MouseArea {
            id: go
            anchors.fill: parent
            hoverEnabled: true
            enabled: !field.busy
            cursorShape: Qt.PointingHandCursor
            onClicked: field.submitted()
        }
    }
}
