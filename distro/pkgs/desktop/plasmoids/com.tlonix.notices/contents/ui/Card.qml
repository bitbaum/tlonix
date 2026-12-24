// One notice: who says it and when, what it is, what can be done about it.
// The same card as it happens and afterwards.
import QtQuick
import org.kde.kirigami as Kirigami
import org.kde.kquickcontrolsaddons as Extra
import org.kde.notificationmanager as Manager
import org.kde.plasma.plasma5support as P5Support

Rectangle {
    id: card
    required property int index
    required property var model
    property var source
    property date now
    property bool wide: true       // in the tray: no glass of its own
    property bool canAnswer: false // a line to type in (only where the window may have the keyboard)
    property bool pressable: Boolean(model.hasDefaultAction) && !model.expired
    signal pressed()

    readonly property bool job: model.type === Manager.Notifications.JobType
    readonly property bool grave: !job && model.urgency === Manager.Notifications.CriticalUrgency
    readonly property bool hovered: hover.hovered
    readonly property bool actionable: buttons.count > 0 || Boolean(model.hasDefaultAction)
    property bool answering: false
    // (The window first takes the keyboard, then grows: both at once, and it keeps its old size.)
    property bool open: false
    onAnsweringChanged: if (answering) opening.start(); else open = false
    Timer { id: opening; interval: 80; onTriggered: { card.open = true; answer.forceActiveFocus(); } }
    readonly property int keep: model.resident ? Manager.Notifications.None : Manager.Notifications.Close
    readonly property var at: source.index(index, 0)
    readonly property string picture: String(model.iconName ?? "")

    // KDE's crash handler says that a program crashed; this says why, when
    // asked: in a terminal, which first shows what would be sent, and to whom.
    readonly property bool crash: model.notifyRcName === "drkonqi-coredump-launcher" && !model.expired
    property bool canExplain: false
    Loader {
        id: explainer
        active: card.crash
        sourceComponent: P5Support.DataSource {
            engine: "executable"
            connectedSources: ["command -v tlonix-why-crash"]
            onNewData: (source, data) => {
                if (source.startsWith("command -v")) card.canExplain = data["exit code"] === 0;
                disconnectSource(source);
            }
        }
    }

    Brand { id: brand }
    implicitHeight: body.implicitHeight + 28
    radius: brand.radius
    color: wide ? (hover.hovered && pressable ? brand.touch : "transparent") : brand.glass
    border.width: wide ? 0 : 1
    border.color: grave ? Qt.alpha(brand.warn, 0.7) : brand.line

    Accessible.role: Accessible.Notification
    Accessible.name: String(model.applicationName ?? "") + ": " + String(model.summary ?? "")
    Accessible.description: String(model.accessibleDescription ?? "")

    function ago(t) {
        const then = new Date(t), mins = Math.floor((now.getTime() - then.getTime()) / 60000);
        if (isNaN(mins) || mins < 1) return "now";
        if (mins < 60) return mins + " min";
        if (then.toDateString() === now.toDateString()) return then.toLocaleTimeString(Qt.locale(), Locale.ShortFormat);
        return Qt.formatDate(then, mins < 6 * 1440 ? "dddd" : "d MMMM");
    }

    HoverHandler { id: hover }
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
        cursorShape: card.pressable ? Qt.PointingHandCursor : Qt.ArrowCursor
        onClicked: mouse => {
            if (mouse.button === Qt.MiddleButton) { if (card.model.closable) card.source.close(card.at); }
            else if (card.pressable) card.pressed();
        }
    }

    component Quiet: Text {
        id: quiet
        signal clicked()
        property bool loud: false
        readonly property Brand look: Brand {}
        color: loud ? look.accent : quietArea.containsMouse ? look.ink : look.inkSoft
        font.family: look.sans
        font.pixelSize: 13
        textFormat: Text.PlainText
        Accessible.role: Accessible.Button
        Accessible.name: text
        Accessible.onPressAction: clicked()
        MouseArea {
            id: quietArea
            anchors.fill: parent
            anchors.margins: -7
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: quiet.clicked()
        }
    }

    Column {
        id: body
        x: 18
        y: 14
        width: parent.width - 36
        spacing: 5

        // Who, and when.
        Item {
            width: parent.width
            height: 18
            Kirigami.Icon {
                id: sign
                width: 16
                height: 16
                anchors.verticalCenter: parent.verticalCenter
                source: card.model.applicationIconName ?? ""
                visible: valid
            }
            Text {
                anchors.left: sign.visible ? sign.right : parent.left
                anchors.leftMargin: sign.visible ? 8 : 0
                anchors.right: when.left
                anchors.rightMargin: 10
                anchors.verticalCenter: parent.verticalCenter
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: String(card.model.applicationName ?? "") + (card.model.originName ? " · " + card.model.originName : "")
                color: brand.inkSoft
                font.family: brand.sans
                font.pixelSize: 12
            }
            Text {
                id: when
                anchors.right: parent.right
                anchors.rightMargin: close.visible ? 22 : 0
                anchors.verticalCenter: parent.verticalCenter
                text: card.job && card.model.jobState !== Manager.Notifications.JobStateStopped ? "" : card.ago(isNaN(card.model.updated) ? card.model.created : card.model.updated)
                color: brand.inkFaint
                font.family: brand.sans
                font.pixelSize: 12
            }
            Quiet {
                id: close
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                visible: card.hovered && (Boolean(card.model.closable) || Boolean(card.model.dismissable))
                text: "✕"
                Accessible.name: "Close"
                onClicked: card.model.closable ? card.source.close(card.at) : card.model.dismissed = true
            }
        }

        // What.
        Row {
            width: parent.width
            spacing: 14
            Column {
                width: parent.width - (art.visible ? art.width + 14 : 0)
                spacing: 3
                Text {
                    width: parent.width
                    visible: text.length > 0
                    text: String(card.model.summary ?? "")
                    textFormat: Text.PlainText
                    wrapMode: Text.Wrap
                    maximumLineCount: 2
                    elide: Text.ElideRight
                    color: brand.ink
                    font.family: brand.serif
                    font.pixelSize: 20
                    lineHeight: 0.95
                }
                Text {
                    width: parent.width
                    visible: text.length > 0
                    // (The service has already reduced it to the few tags a notice may carry.)
                    text: String(card.model.body ?? "")
                    textFormat: Text.StyledText
                    wrapMode: Text.Wrap
                    maximumLineCount: card.wide ? 4 : 6
                    elide: Text.ElideRight
                    color: brand.inkSoft
                    linkColor: brand.accent
                    font.family: brand.sans
                    font.pixelSize: 13
                    lineHeight: 1.15
                    onLinkActivated: link => Qt.openUrlExternally(link)
                }
            }
            Item {
                id: art
                width: 52
                height: 52
                readonly property bool painted: Boolean(card.model.image)
                visible: painted || (card.picture.length > 0 && card.picture !== String(card.model.applicationIconName ?? ""))
                Extra.QImageItem {
                    anchors.fill: parent
                    visible: art.painted
                    image: art.painted ? card.model.image : undefined
                    smooth: true
                    fillMode: Extra.QImageItem.PreserveAspectFit
                }
                Kirigami.Icon {
                    anchors.fill: parent
                    visible: !art.painted
                    source: art.painted ? "" : card.picture
                }
            }
        }

        // How far (copying, downloading).
        Item {
            width: parent.width
            height: 22
            visible: card.job && card.model.jobState !== Manager.Notifications.JobStateStopped
            readonly property real part: Math.max(0, Math.min(1, (card.model.percentage ?? 0) / 100))
            id: progress
            Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 2; radius: 1; color: brand.lineStrong }
            Rectangle { anchors.verticalCenter: parent.verticalCenter; width: moon.x + 2; height: 2; radius: 1; color: brand.accent }
            Moon {
                id: moon
                anchors.verticalCenter: parent.verticalCenter
                width: 14
                height: 14
                x: (parent.width - width) * parent.part
                lit: parent.part
            }
        }

        // What can be done.
        Flow {
            width: parent.width
            topPadding: 5
            spacing: 20
            visible: !card.open && (buttons.count > 0 || (card.crash && card.canExplain) || pause.visible || stop.visible)
            Repeater {
                id: buttons
                model: {
                    const list = [], names = card.model.actionNames ?? [], labels = card.model.actionLabels ?? [];
                    if (card.model.expired) return list;
                    if (card.model.hasReplyAction && card.canAnswer) list.push({ name: "inline-reply", label: String(card.model.replyActionLabel || "Reply") });
                    for (let i = 0; i < names.length; i++) list.push({ name: names[i], label: String(labels[i] ?? "") });
                    return list;
                }
                Quiet {
                    required property var modelData
                    required property int index
                    loud: index === 0
                    text: modelData.label
                    onClicked: {
                        if (modelData.name === "inline-reply") card.answering = true;
                        else card.source.invokeAction(card.at, modelData.name, card.keep);
                    }
                }
            }
            Quiet {
                id: why
                visible: card.crash && card.canExplain
                text: "Find out why"
                onClicked: explainer.item.connectSource("systemd-run --user --collect --quiet tlonix-why-crash")
            }
            Quiet {
                id: pause
                readonly property bool paused: card.model.jobState === Manager.Notifications.JobStateSuspended
                visible: progress.visible && Boolean(card.model.suspendable)
                text: paused ? "Go on" : "Pause"
                onClicked: paused ? card.source.resumeJob(card.at) : card.source.suspendJob(card.at)
            }
            Quiet {
                id: stop
                visible: progress.visible && Boolean(card.model.killable)
                text: "Stop"
                onClicked: card.source.killJob(card.at)
            }
        }

        // The answer.
        Rectangle {
            width: parent.width
            height: 40
            radius: 20
            visible: card.open
            color: brand.touch
            border.width: 1
            border.color: answer.activeFocus ? Qt.alpha(brand.accent, 0.8) : brand.line
            TextInput {
                id: answer
                anchors.fill: parent
                anchors.leftMargin: 16
                anchors.rightMargin: 60
                verticalAlignment: TextInput.AlignVCenter
                clip: true
                color: brand.ink
                selectionColor: Qt.alpha(brand.accent, 0.35)
                font.family: brand.sans
                font.pixelSize: 14
                Accessible.name: "Your reply"
                onAccepted: if (text.length > 0) { const said = text; card.answering = false; card.source.reply(card.at, said, card.keep); }
                Keys.onEscapePressed: { text = ""; card.answering = false; }
                Text {
                    anchors.fill: parent
                    verticalAlignment: Text.AlignVCenter
                    visible: answer.text.length === 0
                    text: String(card.model.replyPlaceholderText || "Your reply")
                    textFormat: Text.PlainText
                    elide: Text.ElideRight
                    color: brand.inkFaint
                    font: answer.font
                }
            }
            Quiet {
                anchors.right: parent.right
                anchors.rightMargin: 16
                anchors.verticalCenter: parent.verticalCenter
                visible: answer.text.length > 0
                loud: true
                text: "Send"
                onClicked: answer.accepted()
            }
        }
    }
}
