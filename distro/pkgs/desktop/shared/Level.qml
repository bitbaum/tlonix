// What the computer says when a key changed something: the volume, the light,
// the keyboard's language. One line of glass: what it is, how much, and the
// Moon on the line, fuller the more there is. The desktop shows it through
// osd/Osd.qml, the locked screen by itself; both are handed the same words by
// Plasma (`icon`, `osdValue`, ...), so those names are Plasma's.
import QtQuick
import org.kde.kirigami as Kirigami

Rectangle {
    id: level
    property int timeout: 1600
    property var osdValue: 0
    property int osdMaxValue: 100
    property string osdAdditionalText: ""
    property string icon: ""
    property bool showingProgress: false

    readonly property real amount: showingProgress ? Number(osdValue) || 0 : 0
    // Louder than the loudspeaker's own full: said by the colour.
    readonly property color light: amount > 100 ? brand.warn : brand.accent

    Brand { id: brand }
    implicitWidth: showingProgress ? 340 : Math.max(200, Math.min(560, words.implicitWidth + (sign.visible ? 88 : 56)))
    implicitHeight: Math.max(56, column.implicitHeight + 26)
    radius: Math.min(28, height / 2)
    color: brand.glass
    border.width: 1
    border.color: brand.line

    Accessible.role: Accessible.AlertMessage
    Accessible.name: showingProgress ? osdAdditionalText + " " + Math.round(amount) + "%" : String(osdValue ?? "")

    Kirigami.Icon {
        id: sign
        x: 22
        anchors.verticalCenter: parent.verticalCenter
        width: 22
        height: 22
        visible: valid && level.icon.length > 0
        source: level.icon.length === 0 ? "" : level.icon.endsWith("-symbolic") ? level.icon : level.icon + "-symbolic"
        fallback: level.icon
        isMask: true
        color: brand.ink
    }

    Column {
        id: column
        anchors.verticalCenter: parent.verticalCenter
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sign.visible ? 60 : 28
        anchors.rightMargin: 26
        spacing: 4

        Text {
            width: parent.width
            visible: level.showingProgress && text.length > 0
            text: level.osdAdditionalText
            textFormat: Text.PlainText
            elide: Text.ElideRight
            color: brand.inkSoft
            font.family: brand.sans
            font.pixelSize: 12
        }
        Item {
            width: parent.width
            height: 28
            visible: level.showingProgress
            Item {
                id: line
                anchors.left: parent.left
                anchors.right: number.left
                anchors.rightMargin: 14
                height: parent.height
                readonly property real part: Math.max(0, Math.min(1, level.amount / Math.max(1, level.osdMaxValue)))
                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: parent.width
                    height: 2
                    radius: 1
                    color: brand.lineStrong
                }
                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    width: moon.x + 2
                    height: 2
                    radius: 1
                    color: level.light
                }
                Moon {
                    id: moon
                    anchors.verticalCenter: parent.verticalCenter
                    width: 18
                    height: 18
                    x: (line.width - width) * line.part
                    lit: Math.min(1, level.amount / Math.min(100, level.osdMaxValue))
                    light: level.light
                    Behavior on x { NumberAnimation { duration: Kirigami.Units.shortDuration; easing.type: Easing.OutCubic } }
                }
            }
            Text {
                id: number
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                width: 44
                horizontalAlignment: Text.AlignRight
                text: Math.round(level.amount)
                color: level.amount > 100 ? brand.warn : brand.ink
                font.family: brand.serif
                font.pixelSize: 26
                font.features: ({ "lnum": 1, "tnum": 1 })
            }
        }
        Text {
            id: words
            width: parent.width
            visible: !level.showingProgress
            text: level.showingProgress ? "" : String(level.osdValue ?? "")
            textFormat: Text.PlainText
            elide: Text.ElideRight
            horizontalAlignment: sign.visible ? Text.AlignLeft : Text.AlignHCenter
            color: brand.ink
            font.family: brand.serif
            font.pixelSize: 21
        }
    }
}
