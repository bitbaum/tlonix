// What the computer says when a key changed something: the volume, the light,
// the keyboard's language. One line of glass: what it is, how much, and the
// Moon on the line, fuller the more there is. The desktop shows it through
// osd/Osd.qml, the locked screen by itself; both are handed the same words by
// Plasma (`icon`, `osdValue`, ...), so those names are Plasma's.
import QtQuick
import org.kde.kirigami as Kirigami
import "words.js" as Words

Rectangle {
    id: level
    property int timeout: 1600
    property var osdValue: 0
    property int osdMaxValue: 100
    property string osdAdditionalText: ""
    property string icon: ""
    property bool showingProgress: false

    // A script inside KWin has no words of ours, so it says these in English
    // (distro/pkgs/keys/windows.js); here they get the person's language.
    readonly property var fromWindows: [Words.mark("Stays on top, on every desktop"), Words.mark("An ordinary window again")]
    readonly property string said: fromWindows.includes(osdValue) ? Words.of(osdValue) : String(osdValue ?? "")
    readonly property real amount: showingProgress ? Number(osdValue) || 0 : 0
    // Louder than the loudspeaker's own full: said by the colour.
    readonly property color light: amount > 100 ? brand.warn : brand.accent

    Brand { id: brand }
    // Never wider than the screen it is on leaves room for.
    readonly property real room: Screen.width > 0 ? Screen.width - 48 : 560
    implicitWidth: Math.min(room, showingProgress ? brand.px(340) : Math.max(200, Math.min(brand.px(560), words.implicitWidth + column.anchors.leftMargin + column.anchors.rightMargin + 2)))
    implicitHeight: Math.max(brand.px(56), column.implicitHeight + brand.px(26))
    radius: Math.min(brand.px(28), height / 2)
    color: brand.glass
    border.width: 1
    border.color: brand.line

    Accessible.role: Accessible.AlertMessage
    Accessible.name: !showingProgress ? said : osdAdditionalText ? Words.t("{name}: {n}%", { name: osdAdditionalText, n: Math.round(amount) }) : Words.t("{n}%", { n: Math.round(amount) })

    Kirigami.Icon {
        id: sign
        x: brand.px(22)
        anchors.verticalCenter: parent.verticalCenter
        width: brand.px(22)
        height: width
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
        anchors.leftMargin: brand.px(sign.visible ? 60 : 28)
        anchors.rightMargin: brand.px(26)
        spacing: 4

        Text {
            width: parent.width
            visible: level.showingProgress && text.length > 0
            text: level.osdAdditionalText
            textFormat: Text.PlainText
            elide: Text.ElideRight
            color: brand.inkSoft
            font.family: brand.sans
            font.pixelSize: brand.px(12)
        }
        Item {
            width: parent.width
            height: brand.px(28)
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
                    width: brand.px(18)
                    height: width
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
                width: brand.px(44)
                horizontalAlignment: Text.AlignRight
                text: Math.round(level.amount)
                color: level.amount > 100 ? brand.warn : brand.ink
                font.family: brand.serif
                font.pixelSize: brand.px(26)
                font.features: ({ "lnum": 1, "tnum": 1 })
            }
        }
        Text {
            id: words
            width: parent.width
            visible: !level.showingProgress
            text: level.showingProgress ? "" : level.said
            textFormat: Text.PlainText
            elide: Text.ElideRight
            horizontalAlignment: sign.visible ? Text.AlignLeft : Text.AlignHCenter
            color: brand.ink
            font.family: brand.serif
            font.pixelSize: brand.px(21)
        }
    }
}
