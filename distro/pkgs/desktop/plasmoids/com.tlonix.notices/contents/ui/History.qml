// What was said, newest first, and how to have quiet.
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

    Layout.preferredWidth: 420
    Layout.preferredHeight: 480
    Layout.minimumWidth: 340
    Layout.minimumHeight: 260
    Brand { id: brand }

    readonly property int others: source.expiredNotificationsCount + source.activeNotificationsCount

    component Word: Text {
        id: word
        signal clicked()
        property bool lit: false
        readonly property Brand look: Brand {}
        color: lit ? look.accent : wordArea.containsMouse ? look.ink : look.inkSoft
        font.family: look.sans
        font.pixelSize: 13
        Accessible.role: Accessible.Button
        Accessible.name: text
        Accessible.onPressAction: clicked()
        MouseArea { id: wordArea; anchors.fill: parent; anchors.margins: -7; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: word.clicked() }
    }

    Item {
        id: head
        width: parent.width
        height: 52
        Text {
            x: 18
            anchors.verticalCenter: parent.verticalCenter
            text: "Notices"
            color: brand.ink
            font.family: brand.serif
            font.italic: true
            font.pixelSize: 23
        }
        Word {
            anchors.right: parent.right
            anchors.rightMargin: 18
            anchors.verticalCenter: parent.verticalCenter
            visible: history.source.expiredNotificationsCount > 0
            text: "Clear"
            onClicked: history.source.clear(Manager.Notifications.ClearExpired)
        }
        Rectangle { anchors.bottom: parent.bottom; x: 18; width: parent.width - 36; height: 1; color: brand.line }
    }

    ListView {
        id: list
        anchors.top: head.bottom
        anchors.bottom: foot.top
        width: parent.width
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        model: history.source
        spacing: 2
        topMargin: 6
        bottomMargin: 6
        Controls.ScrollBar.vertical: Controls.ScrollBar { id: bar; width: 6
            contentItem: Rectangle { radius: 3; color: brand.lineStrong; opacity: bar.active || bar.hovered ? 1 : 0.35 }
        }
        delegate: Card {
            width: list.width
            source: history.source
            now: history.now
            onPressed: { source.invokeDefaultAction(source.index(index, 0), keep); history.leave(); }
        }
    }
    Text {
        anchors.centerIn: list
        visible: list.count === 0
        width: list.width - 60
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        text: history.working ? "Nothing to tell." : "Another program receives the notices."
        color: brand.inkFaint
        font.family: brand.serif
        font.italic: true
        font.pixelSize: 20
    }

    Item {
        id: foot
        anchors.bottom: parent.bottom
        width: parent.width
        height: 46
        Rectangle { x: 18; width: parent.width - 36; height: 1; color: brand.line }
        Row {
            x: 18
            anchors.verticalCenter: parent.verticalCenter
            spacing: 20
            Text {
                text: !history.quiet ? "Quiet:" : history.until && history.until.getTime() - history.now.getTime() < 2 * 86400000 ? "Quiet until " + Qt.formatTime(history.until, "HH:mm") : "Quiet"
                color: history.quiet ? brand.accent : brand.inkFaint
                font.family: brand.sans
                font.pixelSize: 13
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
