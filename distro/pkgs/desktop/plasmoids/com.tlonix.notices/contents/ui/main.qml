// Notices: what programs tell the person. Shown as it happens (Popups.qml),
// kept in the tray afterwards (History.qml), silent when asked to be.
//
// The service that receives them, the rules per program (System Settings,
// Notifications) and the copying of files with its progress are Plasma's
// (org.kde.notificationmanager). What is seen is drawn here. Plasma's own
// widget for the same must not be in the tray beside this one, or everything
// would be said twice; Plasma puts it into every new tray, so it is taken out
// here, each time this one starts.
import QtQuick
import org.kde.notificationmanager as Manager
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasmoid
import org.kde.kcmutils as KCMUtils
import "voice.js" as Voice
import "words.js" as Words

PlasmoidItem {
    id: root

    // Is this the one that shows them as they happen? (voice.js)
    property bool speaks: false
    property var voice: null
    readonly property int screen: Plasmoid.containment ? Plasmoid.containment.screen : 0
    onScreenChanged: if (voice) Voice.elect()
    Component.onDestruction: if (voice) Voice.leave(voice)

    readonly property bool working: Manager.Server.valid
    readonly property int unread: Math.min(99, kept.unreadNotificationsCount)
    property date now: new Date()

    Plasmoid.icon: quiet || !working ? "notifications-disabled-symbolic" : unread > 0 ? "notification-active-symbolic" : "notification-inactive-symbolic"
    Plasmoid.status: unread > 0 || kept.activeJobsCount > 0 || quiet ? PlasmaCore.Types.ActiveStatus : PlasmaCore.Types.PassiveStatus
    Plasmoid.title: Words.t("Notices")
    toolTipMainText: Words.t("Notices")
    toolTipSubText: !working ? Words.t("Another program receives the notices.") : quiet ? Words.t("Quiet") : unread > 0 ? Words.t("{n} new", { n: unread }) : Words.t("Nothing new")

    // ── quiet: asked for, or while a film is full screen, a screen is shared ──
    property bool quiet: false
    readonly property var until: settings.notificationsInhibitedUntil
    readonly property bool asked: { now; const t = until ? until.getTime() : NaN; return !isNaN(t) && now.getTime() < t; }
    readonly property bool shouldBeQuiet: working && (asked || settings.notificationsInhibitedByApplication
        || (settings.inhibitNotificationsWhenFullscreen && settings.fullscreenFocused)
        || (settings.inhibitNotificationsWhenScreensMirrored && settings.screensMirrored))
    onShouldBeQuietChanged: hush()
    function hush() {
        if (quiet === shouldBeQuiet) return;
        quiet = shouldBeQuiet;
        // The service first, so that the summary is not itself held back.
        Manager.Server.inhibited = quiet;
        if (!quiet && speaks)
            shown.showInhibitionSummary(settings.lowPriorityHistory ? Manager.Notifications.LowUrgency : Manager.Notifications.NormalUrgency,
                                        settings.historyBlacklistedApplications, settings.historyBlacklistedServices);
    }
    function beQuiet(hours) {
        if (hours > 0) {
            const t = new Date();
            t.setTime(t.getTime() + hours * 3600000);
            settings.notificationsInhibitedUntil = t;
        } else {
            settings.notificationsInhibitedUntil = undefined;
            settings.revokeApplicationInhibitions();
            settings.fullscreenFocused = false;
            settings.screensMirrored = false;
        }
        settings.save();
        now = new Date();
    }
    Timer {
        interval: 20000
        running: true
        repeat: true
        onTriggered: root.now = new Date()
    }
    Manager.Settings { id: settings }

    // ── as it happens ───────────────────────────────────────────────────
    Manager.Notifications {
        id: shown
        limit: 4
        showExpired: false
        showDismissed: false
        showAddedDuringInhibition: false
        blacklistedDesktopEntries: settings.popupBlacklistedApplications
        blacklistedNotifyRcNames: settings.popupBlacklistedServices
        whitelistedDesktopEntries: root.quiet ? settings.doNotDisturbPopupWhitelistedApplications : []
        whitelistedNotifyRcNames: root.quiet ? settings.doNotDisturbPopupWhitelistedServices : []
        showJobs: settings.jobsInNotifications
        sortMode: Manager.Notifications.SortByTypeAndUrgency
        sortOrder: Qt.AscendingOrder
        groupMode: Manager.Notifications.GroupDisabled
        urgencies: (!root.quiet || settings.criticalPopupsInDoNotDisturbMode ? Manager.Notifications.CriticalUrgency : 0)
                 | (!root.quiet ? Manager.Notifications.NormalUrgency : 0)
                 | (!root.quiet && settings.lowPriorityPopups ? Manager.Notifications.LowUrgency : 0)
        onShowNotificationsRequested: if (root.speaks) root.expanded = true
    }
    Popups {
        id: popups
        source: root.speaks ? shown : null
        rules: settings
        now: root.now
        screenOf: Plasmoid
    }

    // ── afterwards ──────────────────────────────────────────────────────
    Manager.Notifications {
        id: kept
        showExpired: true
        showDismissed: true
        showJobs: settings.jobsInNotifications
        sortMode: Manager.Notifications.SortByDate
        groupMode: Manager.Notifications.GroupDisabled
        ignoreBlacklistDuringInhibition: true
        blacklistedDesktopEntries: settings.historyBlacklistedApplications
        blacklistedNotifyRcNames: settings.historyBlacklistedServices
        urgencies: Manager.Notifications.CriticalUrgency | Manager.Notifications.NormalUrgency
                 | (settings.lowPriorityHistory ? Manager.Notifications.LowUrgency : 0)
    }
    onExpandedChanged: expanded => {
        if (expanded) shown.hideInhibitionSummary();
        else kept.lastRead = undefined; // that is: now
    }

    // For the locked screen: how many of them, and of the helpers, wait.
    Waiting { here: root.speaks; messages: root.unread }

    fullRepresentation: History {
        source: kept
        now: root.now
        quiet: root.quiet
        until: root.asked ? root.until : null
        working: root.working
        onQuietFor: hours => root.beQuiet(hours)
        onLeave: root.expanded = false
    }

    Plasmoid.contextualActions: [
        PlasmaCore.Action {
            text: root.quiet ? Words.t("Not quiet any more") : Words.t("Quiet for an hour")
            icon.name: root.quiet ? "notifications" : "notifications-disabled"
            onTriggered: root.beQuiet(root.quiet ? 0 : 1)
        }
    ]
    PlasmaCore.Action {
        id: configure
        text: Words.t("Choose what may speak…")
        icon.name: "configure"
        onTriggered: KCMUtils.KCMLauncher.openSystemSettings("kcm_notifications")
    }
    function standAlone() {
        // (And Plasma's control for what plays: com.tlonix.playing is in the bar.)
        const stock = ["org.kde.plasma.notifications", "org.kde.plasma.mediacontroller"], tray = Plasmoid.containment ? Plasmoid.containment.configuration : null;
        if (!tray || !tray.extraItems) return; // not in a tray
        const on = Array.from(tray.extraItems);
        if (on.some(s => stock.includes(s))) tray.extraItems = on.filter(s => !stock.includes(s));
    }
    // (Once the tray has finished putting itself together.)
    Timer { interval: 1500; running: true; onTriggered: root.standAlone() }
    Component.onCompleted: {
        Plasmoid.setInternalAction("configure", configure);
        voice = Voice.join(() => root.screen < 0 ? 99 : root.screen, yes => { root.speaks = yes; });
        hush();
    }
}
