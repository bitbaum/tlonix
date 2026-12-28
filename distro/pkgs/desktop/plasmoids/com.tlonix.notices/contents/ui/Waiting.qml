// While the screen is locked: how many helpers wait for an answer, how many are
// at work and how many messages came, for the locked screen (lockscreen/News.qml).
// Three numbers and when they were counted, in a file of this session's own:
// no name, no word of what was said, and the locked screen starts no program.
import QtCore
import QtQuick
import org.kde.plasma.workspace.dbus as DBus

Item {
    id: waiting
    visible: false
    property bool here: false       // of several trays one does it
    property bool locked: false

    Helpers { id: helpers; asking: waiting.here && waiting.locked; every: 20000; onHeard: waiting.tell() }
    function tell() {
        if (!here || !locked) return;
        kept.setValue("waits", helpers.waits);
        kept.setValue("works", helpers.others);
        kept.setValue("messages", unread.item ? unread.item.count : 0);
        kept.setValue("at", Date.now());
        kept.sync();
    }
    // (Counted only while somebody could see it there.)
    Loader { id: unread; active: waiting.here && waiting.locked; sourceComponent: Unread { onCountChanged: waiting.tell() } }
    Settings { id: kept; location: StandardPaths.writableLocation(StandardPaths.RuntimeLocation) + "/tlonix-waiting.ini" }

    DBus.SignalWatcher {
        busType: DBus.BusType.Session
        service: "org.freedesktop.ScreenSaver"
        path: "/ScreenSaver"
        iface: "org.freedesktop.ScreenSaver"
        function dbusActiveChanged(on) { waiting.locked = on; waiting.tell(); }
    }
}
