// One notice: who says it and when, what it is, what can be done about it.
// The same card as it happens and afterwards.
import QtQuick
import org.kde.kirigami as Kirigami
import org.kde.kquickcontrolsaddons as Extra
import org.kde.notificationmanager as Manager
import org.kde.plasma.plasma5support as P5Support
import "words.js" as Words

Rectangle {
    id: card
    required property int index
    required property var model
    property var source
    property date now
    property bool wide: true       // in the tray: no glass of its own
    property bool canAnswer: false // a line to type in (only where the window may have the keyboard)
    property bool pressable: Boolean(model.hasDefaultAction) && !model.expired
    property int lines: wide ? 4 : 6 // of what it says; fewer where there is little room
    property int most: 1000          // the lines of it that fit when somebody asks for the rest
    property bool whole: false       // all of it, asked for
    property bool current: false   // chosen with the keyboard
    signal pressed()

    readonly property bool job: model.type === Manager.Notifications.JobType
    readonly property bool grave: !job && model.urgency === Manager.Notifications.CriticalUrgency
    readonly property bool hovered: hover.hovered
    // A finger does not hover: once one is in use, or after a long press, the way to close it is simply there.
    property bool held: false
    readonly property bool closing: hovered || held || current || Kirigami.Settings.tabletMode || Kirigami.Settings.hasTransientTouchInput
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
    implicitHeight: body.implicitHeight + brand.px(28)
    radius: brand.radius
    color: wide ? (current || (hover.hovered && pressable) ? brand.touch : "transparent") : brand.glass
    border.width: wide ? 0 : 1
    border.color: grave ? Qt.alpha(brand.warn, 0.7) : brand.line

    Accessible.role: Accessible.Notification
    Accessible.name: {
        const what = { program: String(model.applicationName ?? ""), title: String(model.summary ?? "") };
        return grave ? Words.t("Urgent. {program}: {title}", what) : Words.t("{program}: {title}", what);
    }
    Accessible.description: String(model.accessibleDescription ?? "")
    Accessible.onPressAction: if (pressable) pressed()

    function ago(t) {
        const then = new Date(t), mins = Math.floor((now.getTime() - then.getTime()) / 60000);
        if (isNaN(mins) || mins < 1) return Words.t("now");
        if (mins < 60) return Words.t("{n} min", { n: mins });
        if (then.toDateString() === now.toDateString()) return then.toLocaleTimeString(Qt.locale(), Locale.ShortFormat);
        return then.toLocaleDateString(Qt.locale(), mins < 6 * 1440 ? "dddd" : Words.t("d MMMM"));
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
        onPressAndHold: card.held = true
    }

    // What can be done, as words: as far apart as they always were, and each with room for a finger.
    component Word: Quiet {
        property bool loud: false
        readonly property Brand look: Brand {}
        size: 13
        reach: look.px(10)
        light: loud ? look.accent : look.inkSoft
        lit: loud ? look.accent : look.ink
    }

    Column {
        id: body
        x: brand.px(18)
        y: brand.px(14)
        width: parent.width - 2 * x
        spacing: 5

        // Who, and when.
        Item {
            width: parent.width
            height: brand.px(18)
            z: 1
            Kirigami.Icon {
                id: sign
                width: brand.px(16)
                height: width
                anchors.verticalCenter: parent.verticalCenter
                source: card.model.applicationIconName ?? ""
                visible: valid
            }
            Text {
                anchors.left: sign.visible ? sign.right : parent.left
                anchors.leftMargin: sign.visible ? 8 : 0
                anchors.right: urgent.visible ? urgent.left : when.left
                anchors.rightMargin: 10
                anchors.verticalCenter: parent.verticalCenter
                elide: Text.ElideRight
                textFormat: Text.PlainText
                text: String(card.model.applicationName ?? "") + (card.model.originName ? " · " + card.model.originName : "")
                color: brand.inkSoft
                font.family: brand.sans
                font.pixelSize: brand.px(12)
            }
            // Said, not only shown by the colour of the edge.
            Text {
                id: urgent
                anchors.right: when.left
                anchors.rightMargin: when.text.length > 0 ? 10 : 0
                anchors.verticalCenter: parent.verticalCenter
                visible: card.grave
                text: Words.t("Urgent")
                color: brand.warn
                font.family: brand.sans
                font.pixelSize: brand.px(12)
            }
            Text {
                id: when
                anchors.right: parent.right
                anchors.rightMargin: close.visible ? brand.px(22) : 0
                anchors.verticalCenter: parent.verticalCenter
                text: card.job && card.model.jobState !== Manager.Notifications.JobStateStopped ? "" : card.ago(isNaN(card.model.updated) ? card.model.created : card.model.updated)
                color: brand.inkFaint
                font.family: brand.sans
                font.pixelSize: brand.px(12)
            }
            Word {
                id: close
                anchors.right: parent.right
                anchors.rightMargin: -side
                anchors.verticalCenter: parent.verticalCenter
                visible: card.closing && (Boolean(card.model.closable) || Boolean(card.model.dismissable))
                text: "✕"
                Accessible.name: Words.t("Close")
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
                    maximumLineCount: card.most > 1 ? 2 : 1
                    elide: Text.ElideRight
                    color: brand.ink
                    font.family: brand.serif
                    font.pixelSize: brand.px(20)
                    lineHeight: 0.95
                }
                Text {
                    id: words
                    width: parent.width
                    visible: text.length > 0
                    // (The service has already reduced it to the few tags a notice may carry.)
                    text: String(card.model.body ?? "")
                    textFormat: Text.StyledText
                    wrapMode: Text.Wrap
                    maximumLineCount: card.whole ? card.most : card.lines
                    elide: Text.ElideRight
                    color: brand.inkSoft
                    linkColor: brand.accent
                    font.family: brand.sans
                    font.pixelSize: brand.px(13)
                    lineHeight: 1.15
                    onLinkActivated: link => Qt.openUrlExternally(link)
                }
            }
            Item {
                id: art
                width: brand.px(52)
                height: width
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
            height: brand.px(22)
            readonly property bool running: card.job && card.model.jobState !== Manager.Notifications.JobStateStopped
            visible: running
            readonly property real part: Math.max(0, Math.min(1, (card.model.percentage ?? 0) / 100))
            id: progress
            Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 2; radius: 1; color: brand.lineStrong }
            Rectangle { anchors.verticalCenter: parent.verticalCenter; width: moon.x + 2; height: 2; radius: 1; color: brand.accent }
            Moon {
                id: moon
                anchors.verticalCenter: parent.verticalCenter
                width: brand.px(14)
                height: width
                x: (parent.width - width) * parent.part
                lit: parent.part
            }
        }

        // What can be done.
        Item {
            width: parent.width
            // The words stand where words would; the room around them that a
            // finger needs reaches into the card's own edge.
            readonly property real air: (brand.finger - brand.px(16)) / 2
            height: ways.height + ways.y - air
            visible: !card.open && (buttons.count > 0 || (card.crash && card.canExplain) || pause.can || stop.can || rest.can)
            Flow {
                id: ways
                x: -brand.px(10)
                y: brand.px(5) - parent.air
                width: parent.width + 2 * brand.px(10)
                Repeater {
                    id: buttons
                    model: {
                        const list = [], names = card.model.actionNames ?? [], labels = card.model.actionLabels ?? [];
                        if (card.model.expired) return list;
                        if (card.model.hasReplyAction && card.canAnswer) list.push({ name: "inline-reply", label: String(card.model.replyActionLabel || Words.t("Reply")) });
                        for (let i = 0; i < names.length; i++) list.push({ name: names[i], label: String(labels[i] ?? "") });
                        return list;
                    }
                    Word {
                        required property var modelData
                        required property int index
                        loud: index === 0
                        width: Math.min(implicitWidth, ways.width)
                        text: modelData.label
                        onClicked: {
                            if (modelData.name === "inline-reply") card.answering = true;
                            else card.source.invokeAction(card.at, modelData.name, card.keep);
                        }
                    }
                }
                Word {
                    id: why
                    visible: card.crash && card.canExplain
                    text: Words.t("Find out why")
                    onClicked: explainer.item.connectSource("systemd-run --user --collect --quiet tlonix-why-crash")
                }
                Word {
                    id: pause
                    readonly property bool paused: card.model.jobState === Manager.Notifications.JobStateSuspended
                    readonly property bool can: progress.running && Boolean(card.model.suspendable)
                    visible: can
                    text: paused ? Words.t("Go on") : Words.t("Pause")
                    onClicked: paused ? card.source.resumeJob(card.at) : card.source.suspendJob(card.at)
                }
                Word {
                    id: stop
                    readonly property bool can: progress.running && Boolean(card.model.killable)
                    visible: can
                    text: Words.t("Stop")
                    onClicked: card.source.killJob(card.at)
                }
                // What it says is longer than its place.
                Word {
                    id: rest
                    readonly property bool can: card.whole || (words.truncated && card.most > card.lines)
                    visible: can
                    text: card.whole ? Words.t("Less") : Words.t("More")
                    onClicked: card.whole = !card.whole
                }
            }
        }

        // The answer.
        Rectangle {
            width: parent.width
            height: Math.max(brand.finger, brand.px(32))
            radius: height / 2
            visible: card.open
            color: brand.touch
            border.width: 1
            border.color: answer.activeFocus ? Qt.alpha(brand.accent, 0.8) : brand.line
            TextInput {
                id: answer
                anchors.fill: parent
                anchors.leftMargin: brand.px(16)
                anchors.rightMargin: send.visible ? send.width + brand.px(8) : brand.px(16)
                verticalAlignment: TextInput.AlignVCenter
                clip: true
                color: brand.ink
                selectionColor: Qt.alpha(brand.accent, 0.35)
                font.family: brand.sans
                font.pixelSize: brand.px(14)
                Accessible.name: Words.t("Your reply")
                onAccepted: if (text.length > 0) { const said = text; card.answering = false; card.source.reply(card.at, said, card.keep); }
                Keys.onEscapePressed: { text = ""; card.answering = false; }
                Text {
                    anchors.fill: parent
                    verticalAlignment: Text.AlignVCenter
                    visible: answer.text.length === 0
                    text: String(card.model.replyPlaceholderText || Words.t("Your reply"))
                    textFormat: Text.PlainText
                    elide: Text.ElideRight
                    color: brand.inkFaint
                    font: answer.font
                }
            }
            Word {
                id: send
                anchors.right: parent.right
                anchors.rightMargin: brand.px(16) - reach
                anchors.verticalCenter: parent.verticalCenter
                visible: answer.text.length > 0
                loud: true
                text: Words.t("Send")
                onClicked: answer.accepted()
            }
        }
    }
}
