// One program: its picture and its name.
import QtQuick
import org.kde.kirigami as Kirigami

Item {
    id: tile
    required property int index
    required property var model
    property bool chosen: false
    required property var moved // the sheet's: whether a hand moved the pointer
    readonly property string title: String(model.display ?? "")
    readonly property string about: String(model.description ?? "")
    signal picked()
    signal menu()
    signal pointed()

    Accessible.role: Accessible.Button
    Accessible.name: title
    Accessible.description: about
    Accessible.onPressAction: picked()

    Brand { id: brand }
    Rectangle {
        anchors.fill: parent
        anchors.margins: 3
        radius: brand.radius - 2
        color: tile.chosen ? brand.touch : "transparent"
        border.width: tile.chosen ? 1 : 0
        border.color: Qt.alpha(brand.accent, 0.45)
    }
    Kirigami.Icon {
        id: picture
        anchors.horizontalCenter: parent.horizontalCenter
        y: 13
        width: 44
        height: 44
        source: tile.model.decoration
        animated: false
        roundToIconSize: false
    }
    Text {
        anchors.top: picture.bottom
        anchors.topMargin: 7
        anchors.horizontalCenter: parent.horizontalCenter
        width: parent.width - 14
        horizontalAlignment: Text.AlignHCenter
        text: tile.title
        textFormat: Text.PlainText
        wrapMode: Text.Wrap
        maximumLineCount: 2
        elide: Text.ElideRight
        lineHeight: 0.95
        color: tile.chosen ? brand.ink : brand.inkSoft
        font.family: brand.sans
        font.pixelSize: 12
    }
    MouseArea {
        id: hand
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.PointingHandCursor
        onPositionChanged: mouse => { if (tile.moved(hand, mouse)) tile.pointed(); }
        onClicked: mouse => mouse.button === Qt.RightButton ? tile.menu() : tile.picked()
    }
}
