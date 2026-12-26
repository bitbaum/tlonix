// What programs said and nobody has read, and quiet. The list, the time it was
// last read and the settings are Plasma's, one for the whole desktop: what is
// asked for here holds for the notices in the tray (com.tlonix.notices) as well.
import QtQuick
import org.kde.notificationmanager as Manager

Item {
    id: told
    readonly property bool there: Manager.Server.valid
    readonly property int unread: kept.unreadNotificationsCount
    property var newest: []     // the last two of them: { who, words, at }
    property date now
    readonly property var until: settings.notificationsInhibitedUntil
    readonly property bool quiet: { now; const t = until ? until.getTime() : NaN; return !isNaN(t) && Date.now() < t; }
    function set(yes) {
        settings.notificationsInhibitedUntil = yes ? new Date(Date.now() + 3600000) : undefined;
        if (!yes) settings.revokeApplicationInhibitions();
        settings.save();
        now = new Date();
    }
    function read() { kept.lastRead = undefined; } // that is: now

    Manager.Settings { id: settings }
    Manager.Notifications {
        id: kept
        showExpired: true
        showDismissed: true
        showJobs: false
        sortMode: Manager.Notifications.SortByDate
        groupMode: Manager.Notifications.GroupDisabled
        blacklistedDesktopEntries: settings.historyBlacklistedApplications
        blacklistedNotifyRcNames: settings.historyBlacklistedServices
        urgencies: Manager.Notifications.CriticalUrgency | Manager.Notifications.NormalUrgency
    }
    Instantiator {
        id: some
        model: kept
        delegate: QtObject {
            required property string applicationName
            required property string summary
            required property var created
            readonly property string who: applicationName
            readonly property string words: summary
            readonly property var at: created
        }
        onObjectAdded: Qt.callLater(told.look)
        onObjectRemoved: Qt.callLater(told.look)
    }
    onUnreadChanged: Qt.callLater(look)
    function look() {
        const out = [];
        for (let i = 0; i < some.count && out.length < Math.min(2, unread); i++) { const it = some.objectAt(i); if (it) out.push({ who: it.who, words: it.words, at: it.at }); }
        newest = out;
    }
}
