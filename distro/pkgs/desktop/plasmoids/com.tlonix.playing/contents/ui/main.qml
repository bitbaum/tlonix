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
import org.kde.taskmanager as TaskManager

PlasmoidItem {
    id: root

    readonly property var player: players.currentPlayer
    readonly property bool there: player !== null && player.playbackStatus > Mpris.PlaybackStatus.Stopped && (title.length > 0 || playing)
    readonly property bool playing: player !== null && player.playbackStatus === Mpris.PlaybackStatus.Playing
    readonly property string title: player ? player.track : ""
    readonly property string by: player ? player.artist : ""
    readonly property string who: player ? called(player.identity, player.desktopEntry, player.instancePid) : ""

    function toggle() { if (player) player.PlayPause(); }
    function next() { if (player && player.canGoNext) player.Next(); }
    function back() { if (player && player.canGoPrevious) player.Previous(); }

    Mpris.Mpris2Model { id: players }

    // The window of whoever plays. Not every program can be asked to come
    // forward, and some give a name nobody knows them by ("tlonix-music");
    // the desktop knows the window, and the name in the menu.
    TaskManager.TasksModel { id: windows; groupMode: TaskManager.TasksModel.GroupDisabled }
    function windowOf(identity, entry, pid) {
        let same = -1;
        for (let i = windows.count - 1; i >= 0; i--) {
            const at = windows.index(i, 0);
            if (!windows.data(at, TaskManager.AbstractTasksModel.IsWindow)) continue;
            const app = String(windows.data(at, TaskManager.AbstractTasksModel.AppId)).replace(/\.desktop$/, "");
            if (app.length > 0 && (app === entry || app === identity)) return i;
            if (pid > 0 && windows.data(at, TaskManager.AbstractTasksModel.AppPid) === pid) same = i;
        }
        return same;
    }
    function called(identity, entry, pid) {
        const i = windowOf(identity, entry, pid);
        return i >= 0 && windows.data(windows.index(i, 0), TaskManager.AbstractTasksModel.AppName) || identity;
    }
    readonly property bool canOpen: player !== null && (player.canRaise || windowOf(player.identity, player.desktopEntry, player.instancePid) >= 0)
    function open() {
        if (!player) return;
        const i = windowOf(player.identity, player.desktopEntry, player.instancePid);
        if (player.canRaise) player.Raise();
        else if (i >= 0) windows.requestActivate(windows.index(i, 0));
        expanded = false;
    }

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
        readonly property real wide: root.there ? hand.width + Math.min(200, Math.ceil(full.advanceWidth)) + 18 : 0
        Layout.minimumWidth: wide
        Layout.preferredWidth: wide
        Layout.maximumWidth: wide

        TextMetrics { id: full; font: words.font; text: words.text }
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
