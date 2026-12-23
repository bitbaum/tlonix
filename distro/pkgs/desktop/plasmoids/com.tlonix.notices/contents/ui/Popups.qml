// The notices of this moment: a column of cards at the upper right of the
// first screen, newest things of weight first. One window holds them all, so
// they move up together when one of them goes.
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
    // How tall the column is, from the cards themselves: a window that is not
    // shown yet lays nothing out, and it is shown only when it has a height.
    readonly property real tall: {
        let sum = 0;
        for (let i = 0; i < cards.count; i++) { const c = cards.itemAt(i); if (c) sum += (sum > 0 ? column.spacing : 0) + c.implicitHeight; }
        return sum;
    }
    readonly property bool still: Kirigami.Units.longDuration <= 1
    property int replying: 0
    property int grave: 0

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

    type: grave > 0 ? PlasmaCore.Dialog.CriticalNotification : PlasmaCore.Dialog.Notification
    location: PlasmaCore.Types.Floating
    backgroundHints: PlasmaCore.Dialog.NoBackground
    hideOnWindowDeactivate: false
    flags: replying > 0 ? Qt.Widget : Qt.WindowDoesNotAcceptFocus
    // (Never a window without a size: Wayland ends the whole desktop for that.)
    visible: tall > 1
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

    mainItem: Item {
      width: 380
      height: Math.max(1, popups.tall)
      Column {
        id: column
        width: parent.width
        spacing: 10
        move: Transition { enabled: !popups.still; NumberAnimation { properties: "y"; duration: 220; easing.type: Easing.OutCubic } }

        Repeater {
            id: cards
            model: popups.source
            onItemAdded: index => {
                if (!popups.source) return;
                const at = popups.source.index(index, 0);
                popups.source.stopTimeout(at); // the time is kept here from now on
                popups.source.playSoundHint(at);
            }
            onItemRemoved: (index, item) => { if (popups.source && !item.job && item.said > 0) popups.source.startTimeout(item.said); }

            Card {
                id: card
                width: column.width
                source: popups.source
                now: popups.now
                wide: false
                canAnswer: true
                height: implicitHeight
                // Its number, kept: when the card goes, the entry it showed is already gone.
                property int said: 0
                pressable: Boolean(model.hasDefaultAction) || Boolean(model.desktopEntry)
                onPressed: {
                    if (model.hasDefaultAction) source.invokeDefaultAction(source.index(index, 0), keep);
                    else if (popups.bringForward(String(model.desktopEntry)) && !model.resident) source.close(source.index(index, 0));
                }
                onAnsweringChanged: popups.replying += answering ? 1 : -1
                onGraveChanged: popups.grave += grave ? 1 : -1
                Component.onCompleted: {
                    said = Number(model.notificationId) || 0;
                    if (grave) popups.grave++;
                    if (!job && model.desktopEntry && !model.notifyRcName) {
                        // So that it can be found in System Settings later.
                        popups.rules.registerKnownApplication(model.desktopEntry);
                        popups.rules.save();
                    }
                }
                Component.onDestruction: {
                    if (answering) popups.replying--;
                    if (grave) popups.grave--;
                }

                // How long it stays: what the program asks for, else what the settings say. Never while the pointer is on it.
                readonly property int stays: {
                    const usual = popups.rules.popupTimeout + ((model.urls ?? []).length > 0 ? 5000 : 0);
                    if (job) return model.jobState === Manager.Notifications.JobStateStopped || !popups.rules.permanentJobPopups ? usual : 0;
                    return model.timeout === -1 ? usual : model.timeout;
                }
                Timer {
                    interval: Math.max(1, card.stays)
                    running: card.stays > 0 && popups.visible && !card.hovered && !card.answering
                    onTriggered: {
                        if (card.job && card.model.jobState !== Manager.Notifications.JobStateStopped) card.model.dismissed = true;
                        else if (card.model.resident || (card.actionable && !card.model.transient)) card.model.expired = true;
                        else card.source.expire(card.source.index(card.index, 0));
                    }
                }
                onHoveredChanged: if (hovered) model.read = true

                opacity: 0
                NumberAnimation on opacity { to: 1; duration: popups.still ? 0 : 240; easing.type: Easing.OutCubic }
            }
        }
      }
    }
}
