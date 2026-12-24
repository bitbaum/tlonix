// Where a password is typed, on the locked screen and at the login: one
// line, a gold edge while it has the keyboard, an arrow to go.
import QtQuick
import "words.js" as Words

Rectangle {
    id: field
    property alias text: input.text
    property string placeholder: Words.t("Password")
    property bool secret: true
    property bool busy: false
    signal submitted()

    Brand { id: brand }
    implicitWidth: brand.px(360)
    implicitHeight: brand.px(48)
    radius: height / 2
    color: Qt.rgba(11 / 255, 11 / 255, 14 / 255, 0.82)
    border.width: 1
    border.color: input.activeFocus ? Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.8) : Qt.rgba(237 / 255, 237 / 255, 240 / 255, 0.18)

    function take() { input.forceActiveFocus(); }
    function clear() { input.text = ""; }

    Text {
        anchors.verticalCenter: parent.verticalCenter
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: brand.px(20)
        anchors.rightMargin: brand.px(20)
        visible: input.text.length === 0
        text: field.placeholder
        elide: Text.ElideRight
        color: brand.inkFaint
        font.family: brand.sans
        font.pixelSize: brand.px(15)
    }
    TextInput {
        id: input
        anchors.fill: parent
        anchors.leftMargin: brand.px(20)
        anchors.rightMargin: go.width
        verticalAlignment: TextInput.AlignVCenter
        focus: true
        // (A TextInput is no stop for Tab unless told: without this, Tab goes to
        // the quiet words and never comes back.)
        activeFocusOnTab: true
        Accessible.name: field.placeholder
        enabled: !field.busy
        echoMode: field.secret ? TextInput.Password : TextInput.Normal
        passwordCharacter: "•"
        color: brand.ink
        selectionColor: Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.35)
        selectedTextColor: brand.ink
        font.family: brand.sans
        font.pixelSize: brand.px(15)
        clip: true
        onAccepted: field.submitted()
    }
    Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        anchors.right: parent.right
        anchors.rightMargin: (parent.height - height) / 2
        width: brand.px(36)
        height: width
        radius: width / 2
        color: field.busy ? Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.45) : go.containsMouse ? Qt.lighter(brand.accent, 1.08) : brand.accent
        visible: input.text.length > 0
        Text {
            anchors.centerIn: parent
            text: "→"
            color: brand.ground
            font.family: brand.sans
            font.pixelSize: brand.px(17)
            font.weight: Font.DemiBold
        }
    }
    // The whole right end of the field sends it, not the arrow's disc alone.
    Item {
        anchors.right: parent.right
        width: go.width
        height: parent.height
        visible: input.text.length > 0
        Accessible.role: Accessible.Button
        Accessible.name: Words.t("Go")
        Accessible.onPressAction: if (!field.busy) field.submitted()
        MouseArea {
            id: go
            width: Math.max(brand.finger, brand.px(52))
            height: parent.height
            hoverEnabled: true
            enabled: !field.busy
            cursorShape: Qt.PointingHandCursor
            onClicked: field.submitted()
        }
    }
}
