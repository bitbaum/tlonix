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
import org.kde.plasma.workspace.dbus as DBus

PlasmoidItem {
    id: root

    readonly property bool working: Manager.Server.valid
    readonly property int unread: Math.min(99, kept.unreadNotificationsCount)
    property date now: new Date()

    Plasmoid.icon: quiet || !working ? "notifications-disabled-symbolic" : unread > 0 ? "notification-active-symbolic" : "notification-inactive-symbolic"
    Plasmoid.status: unread > 0 || kept.activeJobsCount > 0 || quiet ? PlasmaCore.Types.ActiveStatus : PlasmaCore.Types.PassiveStatus
    toolTipMainText: "Notices"
    toolTipSubText: !working ? "Another program receives them" : quiet ? "Quiet" : unread > 0 ? unread + " new" : "Nothing new"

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
        if (!quiet)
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
        limit: 6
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
        onShowNotificationsRequested: root.expanded = true
    }
    Popups {
        id: popups
        source: shown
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
    onExpandedChanged: {
        if (expanded) shown.hideInhibitionSummary();
        else kept.lastRead = undefined; // that is: now
    }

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
            text: root.quiet ? "Not quiet any more" : "Quiet for an hour"
            icon.name: root.quiet ? "notifications" : "notifications-disabled"
            onTriggered: root.beQuiet(root.quiet ? 0 : 1)
        }
    ]
    PlasmaCore.Action {
        id: configure
        text: "Choose what may speak…"
        icon.name: "configure"
        onTriggered: KCMUtils.KCMLauncher.openSystemSettings("kcm_notifications")
    }
    readonly property string alone: `
        panels().concat(desktops()).forEach(function (c) { c.widgets("org.kde.plasma.systemtray").forEach(function (w) {
            w.currentConfigGroup = [];
            var tray = desktopById(w.readConfig("SystrayContainmentId"));
            if (!tray) return;
            tray.currentConfigGroup = ["General"];
            var stock = "org.kde.plasma.notifications";
            var on = String(tray.readConfig("extraItems", "")).split(",");
            if (on.indexOf(stock) < 0 || on.indexOf("com.tlonix.notices") < 0) return;
            tray.writeConfig("extraItems", on.filter(function (s) { return s && s !== stock; }));
            tray.reloadConfig();
        }); });`
    function standAlone() {
        DBus.SessionBus.asyncCall({
            service: "org.kde.plasmashell", path: "/PlasmaShell", iface: "org.kde.PlasmaShell",
            member: "evaluateScript", arguments: [new DBus.string(alone)], signature: "(s)"
        });
    }
    // (Once the tray has finished putting itself together.)
    Timer { interval: 1500; running: true; onTriggered: root.standAlone() }
    Component.onCompleted: {
        Plasmoid.setInternalAction("configure", configure);
        hush();
    }
}
