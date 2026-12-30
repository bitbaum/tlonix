// What is playing, in the bar: pause it, go on, go back, without opening its
// window. It works for every program that tells the desktop what it plays
// (MPRIS): Tlonix's own music, a browser, a film. With nothing playing it is
// one quiet sign: a touch starts the music of the World on the screen
// (tlonix-world-music: no window opens; where it is not installed there is
// nothing to start, and nothing is shown). Who plays, and which one is meant when several do, is Plasma's
// (org.kde.plasma.private.mpris); what is seen is drawn here.
import QtQuick
import QtQuick.Layouts
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasma5support as P5Support
import org.kde.plasma.plasmoid
import org.kde.plasma.private.mpris as Mpris
import org.kde.taskmanager as TaskManager
import "words.js" as Words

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

    // Nothing plays: the World's music, from Tlonix's own player. Whether
    // that is here is asked once; the answer is the command's exit code.
    property bool canStart: false
    property bool starting: false
    readonly property bool shown: there || canStart
    P5Support.DataSource {
        id: shell
        engine: "executable"
        connectedSources: ["command -v tlonix-world-music"]
        onNewData: (source, data) => {
            if (source.startsWith("command -v")) root.canStart = data["exit code"] === 0;
            disconnectSource(source);
        }
    }
    function start() {
        if (!canStart || starting || there) return;
        starting = true;
        // On its own, not as a child of the bar: the music goes on when the bar starts anew.
        shell.connectSource("systemd-run --user --collect --quiet tlonix-world-music");
        patience.restart();
    }
    // If nothing came of it, the sign can be touched again.
    Timer { id: patience; interval: 20000; onTriggered: root.starting = false }
    onExpandedChanged: if (expanded && !there) { expanded = false; start(); }

    // What the bars leave free of this screen: the small window stays inside it.
    readonly property rect room: {
        const free = Plasmoid.containment ? Plasmoid.containment.availableScreenRect : null;
        return free && free.width > 0 ? free : Qt.rect(0, 0, Screen.width, Screen.height);
    }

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
    Plasmoid.title: Words.t("Now playing")
    Plasmoid.status: shown ? PlasmaCore.Types.ActiveStatus : PlasmaCore.Types.HiddenStatus
    toolTipMainText: there ? (title || who) : Words.t("This World’s music")
    toolTipSubText: there ? by : ""
    onThereChanged: { starting = false; if (!there) expanded = false; }

    Brand { id: brand }

    preferredRepresentation: compactRepresentation
    compactRepresentation: Item {
        id: strip
        visible: root.shown
        readonly property real wide: talks ? hand.width + Math.min(brand.px(200), Math.ceil(full.advanceWidth)) + 18 : root.shown ? hand.width + 4 : 0
        // A bar at the side has no room for a title: there the Moon stands for it, under the sign.
        readonly property bool upright: Plasmoid.formFactor === PlasmaCore.Types.Vertical
        readonly property bool talks: root.there && !upright
        // In a full bar the title gives way first; enough of it stays to be pressed.
        Layout.minimumWidth: upright ? 0 : Math.min(wide, hand.width + (root.there ? brand.px(40) : 4))
        Layout.preferredWidth: upright ? -1 : wide
        Layout.maximumWidth: upright ? Infinity : wide
        readonly property real high: root.there ? width * 2 : root.shown ? width : 0
        Layout.minimumHeight: upright ? high : 0
        Layout.maximumHeight: upright ? high : Infinity

        TextMetrics { id: full; font: words.font; text: words.text }
        Sign {
            id: hand
            anchors.verticalCenter: parent.verticalCenter
            anchors.verticalCenterOffset: strip.upright && root.there ? -strip.height / 4 : 0
            x: strip.upright ? (strip.width - width) / 2 : 0
            width: Math.min(brand.px(32), strip.upright ? strip.width : strip.height)
            height: width
            sign: root.playing ? "pause" : "play"
            light: root.there ? brand.accent : brand.inkSoft
            opacity: root.starting ? 0.4 : 1
            says: root.playing ? Words.t("Pause") : root.there ? Words.t("Play") : Words.t("This World’s music")
            onPressed: root.there ? root.toggle() : root.start()
        }
        MouseArea {
            anchors { left: strip.upright ? parent.left : hand.right; right: parent.right; top: parent.top; bottom: parent.bottom; topMargin: strip.upright ? strip.height / 2 : 0 }
            visible: root.there
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.MiddleButton
            cursorShape: Qt.PointingHandCursor
            Accessible.role: Accessible.Button
            Accessible.name: Words.t("Now playing: {title}", { title: root.title || root.who })
            Accessible.onPressAction: root.expanded = !root.expanded
            // (Handled here: the sign beside it takes the same keys for pause.)
            activeFocusOnTab: true
            Keys.onPressed: event => {
                if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter || event.key === Qt.Key_Space) { root.expanded = !root.expanded; event.accepted = true; }
            }
            onClicked: mouse => { if (mouse.button === Qt.MiddleButton) root.toggle(); else root.expanded = !root.expanded; }
            Moon { visible: strip.upright; anchors.centerIn: parent; width: brand.px(18); height: width; lit: 0.5 }
            Text {
                id: words
                visible: strip.talks
                anchors { left: parent.left; right: parent.right; leftMargin: 6; rightMargin: 8; verticalCenter: parent.verticalCenter }
                text: root.title || root.who
                textFormat: Text.PlainText
                elide: Text.ElideRight
                maximumLineCount: 1
                color: parent.containsMouse || parent.activeFocus || root.expanded ? brand.ink : brand.inkSoft
                font.family: brand.sans
                font.pixelSize: brand.px(13)
            }
        }
    }

    fullRepresentation: Player { bar: root; programs: players }

    Plasmoid.contextualActions: [
        PlasmaCore.Action {
            text: root.playing ? Words.t("Pause") : Words.t("Play")
            icon.name: root.playing ? "media-playback-pause" : "media-playback-start"
            enabled: root.there
            onTriggered: root.toggle()
        },
        PlasmaCore.Action {
            text: Words.t("Next")
            icon.name: "media-skip-forward"
            enabled: root.player !== null && root.player.canGoNext
            onTriggered: root.next()
        }
    ]
}
