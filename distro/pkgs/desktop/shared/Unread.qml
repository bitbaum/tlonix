// What programs said and nobody has read: how many, and the last two.
// Counted here, because Plasma's own count leaves out what is not read as long
// as any notice is still on the screen, and behind a locked screen one often is.
import QtQuick
import org.kde.notificationmanager as Manager

Item {
    id: all
    visible: false
    property int count: 0
    property var newest: []     // { who, words, at }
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
        onLastReadChanged: Qt.callLater(all.look)
    }
    Instantiator {
        id: some
        model: kept
        delegate: QtObject {
            required property string applicationName
            required property string summary
            required property var created
            required property var updated
            required property bool read
            // (What was never changed has no time of its change.)
            readonly property var at: updated && !isNaN(updated.getTime()) ? updated : created
            onReadChanged: Qt.callLater(all.look)
            onAtChanged: Qt.callLater(all.look)
        }
        onObjectAdded: Qt.callLater(all.look)
        onObjectRemoved: Qt.callLater(all.look)
    }
    Component.onCompleted: look()
    function look() {
        const since = kept.lastRead && !isNaN(kept.lastRead.getTime()) ? kept.lastRead.getTime() : 0, out = [];
        for (let i = 0; i < some.count; i++) {
            const it = some.objectAt(i);
            if (it && !it.read && it.at && it.at.getTime() > since) out.push({ who: it.applicationName, words: it.summary, at: it.at });
        }
        out.sort((a, b) => b.at - a.at);
        newest = out.slice(0, 2);
        count = out.length;
    }
}
