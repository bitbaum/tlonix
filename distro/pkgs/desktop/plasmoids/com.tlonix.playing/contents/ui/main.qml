// What is playing, in the bar: pause it, go on, go back, without opening its
// window. It works for every program that tells the desktop what it plays
// (MPRIS): Tlonix's own music, a browser, a film. With nothing playing it is
// not there. Who plays, and which one is meant when several do, is Plasma's
// (org.kde.plasma.private.mpris); what is seen is drawn here.
import QtQuick
import QtQuick.Layouts
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasmoid
import org.kde.plasma.private.mpris as Mpris

PlasmoidItem {
    id: root

    readonly property var player: players.currentPlayer
    readonly property bool there: player !== null && player.playbackStatus > Mpris.PlaybackStatus.Stopped && (title.length > 0 || playing)
    readonly property bool playing: player !== null && player.playbackStatus === Mpris.PlaybackStatus.Playing
    readonly property string title: player ? player.track : ""
    readonly property string by: player ? player.artist : ""
    readonly property string who: player ? player.identity : ""

    function toggle() { if (player) player.PlayPause(); }
    function next() { if (player && player.canGoNext) player.Next(); }
    function back() { if (player && player.canGoPrevious) player.Previous(); }

    Mpris.Mpris2Model { id: players }

    Plasmoid.icon: playing ? "media-playback-pause" : "media-playback-start"
    Plasmoid.title: "Now playing"
    Plasmoid.status: there ? PlasmaCore.Types.ActiveStatus : PlasmaCore.Types.HiddenStatus
    toolTipMainText: title || who
    toolTipSubText: by
    onThereChanged: if (!there) expanded = false

    Brand { id: brand }

    preferredRepresentation: compactRepresentation
    compactRepresentation: Item {
        id: strip
        visible: root.there
        readonly property real wide: root.there ? hand.width + Math.min(200, words.implicitWidth) + 18 : 0
        Layout.minimumWidth: wide
        Layout.preferredWidth: wide
        Layout.maximumWidth: wide

        Sign {
            id: hand
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(32, strip.height)
            height: width
            sign: root.playing ? "pause" : "play"
            light: brand.accent
            says: root.playing ? "Pause" : "Play"
            onPressed: root.toggle()
        }
        MouseArea {
            anchors { left: hand.right; right: parent.right; top: parent.top; bottom: parent.bottom }
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.MiddleButton
            cursorShape: Qt.PointingHandCursor
            Accessible.role: Accessible.Button
            Accessible.name: "Now playing: " + root.title
            Accessible.onPressAction: root.expanded = !root.expanded
            onClicked: mouse => { if (mouse.button === Qt.MiddleButton) root.toggle(); else root.expanded = !root.expanded; }
            Text {
                id: words
                anchors { left: parent.left; right: parent.right; leftMargin: 6; rightMargin: 8; verticalCenter: parent.verticalCenter }
                text: root.title || root.who
                textFormat: Text.PlainText
                elide: Text.ElideRight
                maximumLineCount: 1
                color: parent.containsMouse || root.expanded ? brand.ink : brand.inkSoft
                font.family: brand.sans
                font.pixelSize: 13
            }
        }
    }

    fullRepresentation: Player { bar: root; programs: players }

    Plasmoid.contextualActions: [
        PlasmaCore.Action {
            text: root.playing ? "Pause" : "Play"
            icon.name: root.playing ? "media-playback-pause" : "media-playback-start"
            enabled: root.there
            onTriggered: root.toggle()
        },
        PlasmaCore.Action {
            text: "Next"
            icon.name: "media-skip-forward"
            enabled: root.player !== null && root.player.canGoNext
            onTriggered: root.next()
        }
    ]
}
