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
    Accessible.selectable: true
    Accessible.selected: chosen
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
        y: brand.px(13)
        width: brand.px(44)
        height: width
        source: tile.model.decoration
        animated: false
        roundToIconSize: false
    }
    // A long word (German has them) is set a little smaller before it is broken.
    TextMetrics {
        id: longest
        font.family: brand.sans
        font.pixelSize: brand.px(12)
        text: tile.title.split(/[\s-]+/).reduce((a, b) => b.length > a.length ? b : a, "")
    }
    Text {
        anchors.top: picture.bottom
        anchors.topMargin: brand.px(7)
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
        font.pixelSize: Math.max(brand.px(10), Math.min(brand.px(12), Math.floor(brand.px(12) * width / Math.max(1, longest.advanceWidth))))
    }
    MouseArea {
        id: hand
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: Qt.PointingHandCursor
        onPositionChanged: mouse => { if (tile.moved(hand, mouse)) tile.pointed(); }
        onClicked: mouse => mouse.button === Qt.RightButton ? tile.menu() : tile.picked()
        onPressAndHold: tile.menu() // a finger has no right button
    }
}
