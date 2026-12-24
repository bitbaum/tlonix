// The small window over the bar: the picture, what it is, back, pause, next,
// how far it is, and the way to the program itself.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.private.mpris as Mpris
import "words.js" as Words

Item {
    id: panel
    required property var bar
    required property var programs
    readonly property var player: bar.player
    readonly property real length: player ? player.length : 0
    property real at: 0

    Brand { id: brand }
    Layout.preferredWidth: Math.min(brand.px(360), bar.room.width - 28)
    Layout.minimumWidth: Layout.preferredWidth
    Layout.maximumWidth: Layout.preferredWidth
    Layout.preferredHeight: Math.min(page.contentHeight, bar.room.height - 20)
    Layout.minimumHeight: Layout.preferredHeight
    Layout.maximumHeight: Layout.preferredHeight

    function time(us) {
        const s = Math.max(0, Math.floor(us / 1000000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
        const two = n => (n < 10 ? "0" : "") + n;
        return (h > 0 ? h + ":" + two(m) : m) + ":" + two(s % 60);
    }
    Timer {
        interval: 1000
        running: panel.bar.expanded && panel.player !== null && panel.length > 0
        repeat: true
        triggeredOnStart: true
        onTriggered: { panel.player.updatePosition(); if (!line.held) panel.at = panel.player.position; }
    }
    focus: true
    Keys.onSpacePressed: bar.toggle()
    Keys.onRightPressed: bar.next()
    Keys.onLeftPressed: bar.back()
    Keys.onReturnPressed: bar.open()
    Keys.onEnterPressed: bar.open()

    // All of it is in sight; only very large letters on a low screen have to be scrolled.
    Flickable {
        id: page
        anchors.fill: parent
        contentHeight: column.implicitHeight + 40
        interactive: contentHeight > height + 1
        clip: interactive
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: column
            x: 20; y: 20
            width: parent.width - 40
            spacing: 18

            Row {
                width: parent.width
                spacing: 16
                Rectangle {
                    id: frame
                    width: brand.px(76); height: width
                    radius: 8
                    color: "#1b1b21"
                    border.width: 1
                    border.color: brand.line
                    clip: true
                    Moon { anchors.centerIn: parent; width: brand.px(30); height: width; lit: panel.length > 0 ? panel.at / panel.length : 0.5; visible: art.status !== Image.Ready }
                    // (An Image has square corners, and they stood out of the round frame.)
                    Kirigami.ShadowedImage {
                        id: art
                        anchors { fill: parent; margins: 1 }
                        // Only a picture that is already on this computer: showing
                        // what plays asks nobody on the network for anything.
                        source: panel.player && /^file:/.test(panel.player.artUrl) ? panel.player.artUrl : ""
                        fillMode: Image.PreserveAspectCrop
                        asynchronous: true
                        radius: frame.radius - 1
                        color: "transparent"
                        sourceSize: Qt.size(frame.width * 2, frame.width * 2)
                    }
                }
                Column {
                    width: parent.width - frame.width - parent.spacing
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 4
                    Text {
                        width: parent.width
                        text: panel.bar.title || panel.bar.who
                        textFormat: Text.PlainText
                        wrapMode: Text.Wrap
                        maximumLineCount: 2
                        elide: Text.ElideRight
                        color: brand.ink
                        font.family: brand.serif
                        font.pixelSize: brand.px(22)
                        lineHeight: 0.95
                    }
                    Text {
                        width: parent.width
                        visible: text.length > 0
                        text: panel.bar.by
                        textFormat: Text.PlainText
                        elide: Text.ElideRight
                        color: brand.inkSoft
                        font.family: brand.sans
                        font.pixelSize: brand.px(13)
                    }
                }
            }

            // How far it is. A press on the line goes there, where the program allows it.
            Column {
                width: parent.width
                visible: panel.length > 0
                spacing: 2
                Item {
                    id: line
                    width: parent.width
                    height: 20
                    readonly property bool held: grip.pressed
                    // With the keyboard: five seconds to either side.
                    function go(seconds) {
                        panel.at = Math.max(0, Math.min(panel.length, panel.at + seconds * 1000000));
                        panel.player.position = panel.at;
                    }
                    activeFocusOnTab: grip.enabled
                    Keys.onPressed: event => {
                        const side = event.key === Qt.Key_Right ? 5 : event.key === Qt.Key_Left ? -5 : 0;
                        if (!side || !grip.enabled) return;
                        go(side);
                        event.accepted = true; // (or it would be the next piece)
                    }
                    Accessible.role: Accessible.Slider
                    Accessible.name: Words.t("How far it is")
                    Accessible.description: Words.t("{at} of {length}", { at: panel.time(panel.at), length: panel.time(panel.length) })
                    Accessible.focusable: grip.enabled
                    Accessible.onIncreaseAction: if (grip.enabled) go(5)
                    Accessible.onDecreaseAction: if (grip.enabled) go(-5)
                    readonly property real part: panel.length > 0 ? Math.max(0, Math.min(1, panel.at / panel.length)) : 0
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 2; radius: 1; color: brand.lineStrong }
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: parent.width * line.part; height: 2; radius: 1; color: brand.accent }
                    Rectangle {
                        visible: grip.enabled
                        anchors.verticalCenter: parent.verticalCenter
                        x: (parent.width - width) * line.part
                        width: brand.px(line.activeFocus ? 14 : 10); height: width; radius: width / 2
                        color: brand.accent
                    }
                    MouseArea {
                        id: grip
                        anchors.fill: parent
                        // Room for a finger, and the hand that is on it does not scroll.
                        anchors.topMargin: (parent.height - brand.finger) / 2
                        anchors.bottomMargin: anchors.topMargin
                        preventStealing: true
                        enabled: panel.player !== null && panel.player.canSeek
                        cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                        function to(x) { panel.at = Math.max(0, Math.min(1, x / width)) * panel.length; }
                        onPressed: mouse => to(mouse.x)
                        onPositionChanged: mouse => to(mouse.x)
                        onReleased: panel.player.position = panel.at
                    }
                }
                Item {
                    width: parent.width
                    height: brand.px(14)
                    Text { text: panel.time(panel.at); color: brand.inkFaint; font.family: brand.sans; font.pixelSize: brand.px(11); font.features: ({ "tnum": 1 }) }
                    Text { anchors.right: parent.right; text: panel.time(panel.length); color: brand.inkFaint; font.family: brand.sans; font.pixelSize: brand.px(11); font.features: ({ "tnum": 1 }) }
                }
            }

            Row {
                anchors.horizontalCenter: parent.horizontalCenter
                spacing: 22
                Sign { anchors.verticalCenter: parent.verticalCenter; width: brand.px(36); height: width; sign: "back"; says: Words.t("Back"); enabled: panel.player !== null && panel.player.canGoPrevious; onPressed: panel.bar.back() }
                Sign { width: brand.px(48); height: width; ring: true; light: brand.accent; sign: panel.bar.playing ? "pause" : "play"; says: panel.bar.playing ? Words.t("Pause") : Words.t("Play"); onPressed: panel.bar.toggle() }
                Sign { anchors.verticalCenter: parent.verticalCenter; width: brand.px(36); height: width; sign: "next"; says: Words.t("Next"); enabled: panel.player !== null && panel.player.canGoNext; onPressed: panel.bar.next() }
            }

            Item {
                width: parent.width
                height: brand.px(20)
                Text {
                    anchors { left: parent.left; right: open.left; rightMargin: 2; verticalCenter: parent.verticalCenter }
                    text: panel.bar.who
                    textFormat: Text.PlainText
                    elide: Text.ElideRight
                    color: brand.inkFaint
                    font.family: brand.sans
                    font.pixelSize: brand.px(12)
                }
                Quiet {
                    id: open
                    anchors { right: parent.right; rightMargin: -reach; verticalCenter: parent.verticalCenter }
                    visible: panel.bar.canOpen
                    text: Words.t("Open")
                    size: 12
                    reach: brand.px(10)
                    lit: brand.accent
                    Accessible.name: Words.t("Open {name}", { name: panel.bar.who })
                    onClicked: panel.bar.open()
                }
            }

            // Several at once: choose whose hand this is.
            Flow {
                width: parent.width
                spacing: 8
                visible: several.count > 2 // the first is "whoever plays"
                Repeater {
                    id: several
                    model: panel.programs
                    delegate: Item {
                        id: one
                        required property int index
                        required property string identity
                        required property string desktopEntry
                        required property bool isMultiplexer
                        readonly property bool on: panel.programs.currentIndex === index
                        function choose() { panel.programs.currentIndex = index; }
                        width: Math.max(brand.finger, Math.min(brand.px(150), name.implicitWidth + 20))
                        height: Math.max(brand.finger, pill.height)
                        activeFocusOnTab: true
                        Keys.onReturnPressed: choose()
                        Keys.onEnterPressed: choose()
                        Keys.onSpacePressed: choose()
                        Accessible.role: Accessible.RadioButton
                        Accessible.name: name.text
                        Accessible.checkable: true
                        Accessible.checked: on
                        Accessible.onPressAction: choose()
                        Rectangle {
                            id: pill
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width
                            height: brand.px(26)
                            radius: height / 2
                            color: one.on || one.activeFocus ? brand.touch : "transparent"
                            border.width: 1
                            border.color: one.on ? brand.accent : one.activeFocus ? brand.lineStrong : brand.line
                            Text {
                                id: name
                                anchors { left: parent.left; right: parent.right; margins: 10; verticalCenter: parent.verticalCenter }
                                text: one.isMultiplexer ? Words.t("Whoever plays") : panel.bar.called(one.identity, one.desktopEntry, 0)
                                textFormat: Text.PlainText
                                elide: Text.ElideRight
                                color: one.on ? brand.ink : brand.inkSoft
                                font.family: brand.sans
                                font.pixelSize: brand.px(12)
                            }
                        }
                        MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: one.choose() }
                    }
                }
            }
        }
    }
}
