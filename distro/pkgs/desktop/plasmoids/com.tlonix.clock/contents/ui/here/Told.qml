// What programs said and nobody has read, and quiet. The list, the time it was
// last read and the settings are Plasma's, one for the whole desktop: what is
// asked for here holds for the notices in the tray (com.tlonix.notices) as well.
import QtQuick
import org.kde.notificationmanager as Manager
import ".."

Item {
    id: told
    readonly property bool there: Manager.Server.valid
    readonly property int unread: all.count
    readonly property var newest: all.newest     // the last two of them: { who, words, at }
    property date now
    readonly property var until: settings.notificationsInhibitedUntil
    readonly property bool quiet: { now; const t = until ? until.getTime() : NaN; return !isNaN(t) && Date.now() < t; }
    function set(yes) {
        settings.notificationsInhibitedUntil = yes ? new Date(Date.now() + 3600000) : undefined;
        if (!yes) settings.revokeApplicationInhibitions();
        settings.save();
        now = new Date();
    }
    function read() { all.read(); }

    Manager.Settings { id: settings }
    Unread { id: all }
}
