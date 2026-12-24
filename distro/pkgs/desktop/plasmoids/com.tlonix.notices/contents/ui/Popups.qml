// The window of the notices of this moment, at the upper right of the first
// screen, inside what the bars leave free. One window holds them all
// (Pile.qml), so they move up together when one of them goes.
import QtQuick
import QtQuick.Window
import org.kde.kirigami as Kirigami
import org.kde.notificationmanager as Manager
import org.kde.plasma.core as PlasmaCore
import org.kde.taskmanager as TaskManager

PlasmaCore.Dialog {
    id: popups
    required property var source
    required property var rules
    property date now
    property var screenOf: null

    readonly property int gap: 20
    readonly property bool still: Kirigami.Units.longDuration <= 1

    // Where (System Settings, Notifications). Unless it says otherwise: the upper right.
    readonly property int corner: rules.popupPosition
    readonly property bool toLeft: corner === Manager.Settings.TopLeft || corner === Manager.Settings.BottomLeft
    readonly property bool toMiddle: corner === Manager.Settings.TopCenter || corner === Manager.Settings.BottomCenter
    readonly property bool toBottom: corner === Manager.Settings.BottomLeft || corner === Manager.Settings.BottomCenter || corner === Manager.Settings.BottomRight
    readonly property rect area: {
        const box = screenOf && screenOf.containment ? screenOf.containment.availableScreenRect : null;
        const g = screenOf && screenOf.containment ? screenOf.containment.screenGeometry : null;
        if (box && g && box.width > 0) return Qt.rect(g.x + box.x, g.y + box.y, box.width, box.height);
        return Qt.rect(0, 0, Screen.width, Screen.height);
    }

    type: pile.grave > 0 ? PlasmaCore.Dialog.CriticalNotification : PlasmaCore.Dialog.Notification
    location: PlasmaCore.Types.Floating
    backgroundHints: PlasmaCore.Dialog.NoBackground
    hideOnWindowDeactivate: false
    flags: pile.replying > 0 ? Qt.Widget : Qt.WindowDoesNotAcceptFocus
    // (Never a window without a size: Wayland ends the whole desktop for that.)
    visible: pile.tall > 1
    x: toLeft ? area.x + gap : toMiddle ? area.x + (area.width - width) / 2 : area.x + area.width - width - gap
    y: toBottom ? area.y + area.height - height - gap : area.y + gap

    readonly property TaskManager.TasksModel windows: TaskManager.TasksModel { groupMode: TaskManager.TasksModel.GroupDisabled }
    // A notice that says nothing about being pressed: its program's window comes forward.
    function bringForward(entry) {
        for (let i = windows.count - 1; i >= 0; i--) {
            const at = windows.index(i, 0);
            if (windows.data(at, TaskManager.AbstractTasksModel.AppId) === entry + ".desktop") { windows.requestActivate(at); return true; }
        }
        return false;
    }

    mainItem: Pile {
        id: pile
        source: popups.source
        rules: popups.rules
        now: popups.now
        still: popups.still
        shown: popups.visible
        spread: popups.area.width - 2 * popups.gap
        room: popups.area.height - 2 * popups.gap
        forward: popups.bringForward
    }
}
