// What was said, newest first, and how to have quiet. (Its title is the
// tray's own line above it.)
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as Controls
import org.kde.notificationmanager as Manager

FocusScope {
    id: history
    required property var source
    property date now
    property bool quiet: false
    property var until: null
    property bool working: true
    signal quietFor(real hours)
    signal leave()

    Layout.preferredWidth: Math.min(brand.px(420), Screen.width - 48)
    Layout.preferredHeight: Math.min(brand.px(480), Screen.height * 0.7)
    Layout.minimumWidth: Math.min(brand.px(340), Screen.width - 48)
    Layout.minimumHeight: Math.min(brand.px(260), Screen.height * 0.5)
    Brand { id: brand }

    component Word: Quiet {
        readonly property Brand look: Brand {}
        size: 13
        reach: look.px(10)
    }

    ListView {
        id: list
        anchors.top: parent.top
        anchors.bottom: foot.top
        width: parent.width
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        model: history.source
        // With the keyboard: the arrows choose, Enter does what a press does, Delete closes.
        focus: true
        activeFocusOnTab: true
        currentIndex: -1
        Keys.onReturnPressed: if (currentItem && currentItem.pressable) currentItem.pressed()
        Keys.onEnterPressed: if (currentItem && currentItem.pressable) currentItem.pressed()
        Keys.onDeletePressed: if (currentItem && currentItem.model.closable) source.close(source.index(currentIndex, 0))
        spacing: 2
        topMargin: 6
        bottomMargin: 6
        Controls.ScrollBar.vertical: Controls.ScrollBar { id: bar; width: 12; padding: 0; leftPadding: 7; background: null
            contentItem: Rectangle { radius: 3; color: brand.lineStrong; opacity: bar.active || bar.hovered ? 1 : 0.35 }
        }
        delegate: Card {
            width: list.width
            source: history.source
            now: history.now
            current: ListView.isCurrentItem && list.activeFocus
            onPressed: { source.invokeDefaultAction(source.index(index, 0), keep); history.leave(); }
        }
    }
    Text {
        anchors.centerIn: list
        visible: list.count === 0
        width: list.width - brand.px(60)
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        text: history.working ? "Nothing to tell." : "Another program receives the notices."
        color: brand.inkFaint
        font.family: brand.serif
        font.italic: true
        font.pixelSize: brand.px(20)
    }

    Item {
        id: foot
        anchors.bottom: parent.bottom
        width: parent.width
        height: Math.max(46, words.height + 2)
        Rectangle { x: brand.px(18); width: parent.width - 2 * x; height: 1; color: brand.line }
        Word {
            id: clear
            anchors.right: parent.right
            anchors.rightMargin: brand.px(18) - reach
            anchors.verticalCenter: parent.verticalCenter
            visible: history.source.expiredNotificationsCount > 0
            text: "Clear"
            onClicked: history.source.clear(Manager.Notifications.ClearExpired)
        }
        // One line of words; two where one is too short for them.
        Flow {
            id: words
            x: brand.px(18)
            width: parent.width - x - (clear.visible ? clear.width : 0) - brand.px(8)
            anchors.verticalCenter: parent.verticalCenter
            Text {
                height: Math.max(brand.finger, implicitHeight)
                verticalAlignment: Text.AlignVCenter
                rightPadding: brand.px(10)
                text: !history.quiet ? "Quiet:" : history.until && history.until.getTime() - history.now.getTime() < 2 * 86400000 ? "Quiet until " + history.until.toLocaleTimeString(Qt.locale(), Locale.ShortFormat) : "Quiet"
                color: history.quiet ? brand.accent : brand.inkFaint
                font.family: brand.sans
                font.pixelSize: brand.px(13)
            }
            Word { visible: !history.quiet; text: "an hour"; onClicked: history.quietFor(1) }
            Word {
                visible: !history.quiet
                text: "until morning"
                // Eight o'clock, the next one there is.
                onClicked: { const m = new Date(); m.setHours(8, 0, 0, 0); if (m <= new Date()) m.setDate(m.getDate() + 1); history.quietFor((m - new Date()) / 3600000); }
            }
            Word { visible: !history.quiet; text: "until I say so"; onClicked: history.quietFor(24 * 365) }
            Word { visible: history.quiet; text: "Not any more"; onClicked: history.quietFor(0) }
        }
    }
}
