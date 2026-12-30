// The login: the same sky, hour and field as the locked screen
// (pkgs/desktop/shared), with who is logging in above the field. What a
// login must also offer sits quietly at the lower right: which desktop, which
// keyboard, restart, shut down. It speaks SDDM's own objects (sddm,
// userModel, sessionModel, keyboard, screenModel) and nothing else.
//
// All of it works by keyboard alone (up and down for the person, Tab for the
// quiet words) and by finger alone (the module gives the login keys to tap
// where there is a touch screen).
import QtQuick
import "words.js" as Words

Item {
    id: root
    width: 1600
    height: 900

    Brand { id: brand }

    property int userIndex: userModel.lastIndex >= 0 ? userModel.lastIndex : 0
    property string userName: userModel.lastUser
    property int sessionIndex: sessionModel.lastIndex >= 0 ? sessionModel.lastIndex : 0
    property string sessionName: ""
    property string message: ""
    property bool busy: false
    readonly property bool typedName: people.count === 0

    // What stands at the edges keeps this far from them.
    readonly property real side: Math.max(brand.finger, width * 0.07)
    readonly property real foot: Math.max(48, height * 0.1)

    // With several screens SDDM draws this once on each. The sky and the hour
    // are on all of them; the way in is on the main one, and on another once
    // somebody turned to it.
    property bool turnedTo: false
    readonly property bool way: typeof primaryScreen === "undefined" || primaryScreen || Window.active || turnedTo
    onWayChanged: if (way) take()

    // A finger on the field brings up keys to tap, over the lower half: the
    // way in moves above them and the quiet words step aside, until a finger
    // touches the sky.
    property bool tapping: false
    Item {
        anchors.fill: parent
        z: 1
        PointHandler { onActiveChanged: if (active) root.turnedTo = true }
        PointHandler {
            acceptedDevices: PointerDevice.TouchScreen
            onActiveChanged: {
                if (!active) return;
                const on = item => item.visible && item.contains(item.mapFromItem(null, point.scenePosition.x, point.scenePosition.y));
                if (on(password) || on(nameField)) root.tapping = true;
                else if (root.tapping && !on(who)) {
                    root.tapping = false;
                    Qt.inputMethod.hide();
                }
            }
        }
    }

    LayoutMirroring.enabled: Application.layoutDirection === Qt.RightToLeft
    LayoutMirroring.childrenInherit: true

    function take() {
        if (root.typedName && nameField.text.length === 0) nameField.take();
        else password.take();
    }
    function choose(index) {
        if (index < 0 || index >= people.count) return;
        root.userIndex = index;
        root.message = "";
        password.clear();
        password.take();
    }

    function go() {
        const who = root.typedName ? nameField.text : root.userName;
        if (!who) {
            root.message = Words.t("Type your name first.");
            return;
        }
        root.busy = true;
        root.message = "";
        sddm.login(who, password.text, root.sessionIndex);
    }

    Repeater {
        model: screenModel
        Background {
            x: geometry.x
            y: geometry.y
            width: geometry.width
            height: geometry.height
        }
    }

    Rectangle {
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        height: parent.height * 0.7
        gradient: Gradient {
            GradientStop { position: 0.0; color: Qt.rgba(4 / 255, 4 / 255, 5 / 255, 0.0) }
            GradientStop { position: 0.55; color: Qt.rgba(4 / 255, 4 / 255, 5 / 255, 0.55) }
            GradientStop { position: 1.0; color: Qt.rgba(4 / 255, 4 / 255, 5 / 255, 0.9) }
        }
    }

    Column {
        id: corner
        anchors.left: parent.left
        anchors.bottom: parent.bottom
        anchors.leftMargin: root.side
        anchors.bottomMargin: low
        Behavior on anchors.bottomMargin { NumberAnimation { duration: 260; easing.type: Easing.OutCubic } }
        spacing: 0
        readonly property real room: root.width - root.side * 2
        readonly property real low: root.tapping ? root.height * 0.5 : root.foot
        // What is left above the way in. The hour is there where it has the
        // room, and steps aside where not: a low screen, large letters, the
        // keys to tap.
        readonly property real above: root.height - low - wayIn.height - (more.visible && !more.beside ? more.y + more.height : 12)

        Face {
            unit: root.height
            wide: root.width
            visible: tall <= corner.above
        }

        Column {
            id: wayIn
            topPadding: brand.px(20)

            // Who: every person of this computer, the one logging in lit. More
            // than fit are reached with the arrows, the wheel or a finger.
            Flickable {
                id: who
                visible: root.way && people.count > 0
                width: Math.min(names.width, corner.room)
                height: names.height
                contentWidth: names.width
                contentHeight: names.height
                flickableDirection: Flickable.HorizontalFlick
                boundsBehavior: Flickable.StopAtBounds
                interactive: contentWidth > width
                clip: interactive
                function bring(item) {
                    if (!interactive || !item) return;
                    const spare = Math.max(0, Math.min(names.spacing * 2, (width - item.width) / 2));
                    contentX = Math.max(0, Math.min(contentWidth - width, Math.max(item.x + item.width + spare - width, Math.min(contentX, item.x - spare))));
                }
                Behavior on contentX { enabled: root.there && !who.dragging && !who.flicking; NumberAnimation { duration: 260; easing.type: Easing.OutCubic } }
                onInteractiveChanged: bring(people.itemAt(root.userIndex))
                onContentWidthChanged: bring(people.itemAt(root.userIndex))
                onWidthChanged: bring(people.itemAt(root.userIndex))

                Row {
                    id: names
                    spacing: brand.px(22)
                    Repeater {
                        id: people
                        model: userModel
                        Item {
                            id: person
                            required property int index
                            required property string name
                            required property string realName
                            readonly property bool chosen: index === root.userIndex
                            // Only half in sight: said more quietly.
                            readonly property bool whole: !who.interactive || (x >= who.contentX - 1 && x + width <= who.contentX + who.width + 1)
                            function tell() {
                                if (!chosen) return;
                                root.userName = name;
                                who.bring(person);
                            }
                            onChosenChanged: tell()
                            Component.onCompleted: tell()
                            width: Math.max(brand.finger, called.width)
                            height: Math.max(brand.finger, called.height)
                            Accessible.role: Accessible.RadioButton
                            Accessible.name: called.text
                            Accessible.checked: chosen
                            Accessible.onPressAction: root.choose(index)
                            Text {
                                id: called
                                anchors.verticalCenter: parent.verticalCenter
                                width: Math.min(implicitWidth, corner.room, brand.px(420))
                                text: person.realName.length > 0 ? person.realName : person.name
                                textFormat: Text.PlainText
                                elide: Text.ElideRight
                                color: person.chosen ? brand.ink : brand.inkSoft
                                opacity: person.whole ? 1 : 0.45
                                font.family: brand.serif
                                font.italic: true
                                font.pixelSize: brand.px(26)
                            }
                            Rectangle {
                                visible: person.chosen && people.count > 1
                                anchors.top: called.bottom
                                width: called.width
                                height: 1
                                color: brand.accent
                            }
                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.choose(person.index)
                            }
                        }
                    }
                }
            }

            Item { width: 1; height: brand.px(6) }

            Field {
                id: nameField
                visible: root.way && root.typedName
                width: Math.min(implicitWidth, corner.room)
                placeholder: Words.t("Your name")
                secret: false
                busy: root.busy
                onSubmitted: password.take()
            }

            Item { width: 1; height: root.typedName ? 10 : 0 }

            Field {
                id: password
                visible: root.way
                width: Math.min(implicitWidth, corner.room)
                placeholder: Words.t("Password")
                busy: root.busy
                onSubmitted: root.go()
                Keys.onUpPressed: root.choose(root.userIndex - 1)
                Keys.onDownPressed: root.choose(root.userIndex + 1)
            }

            Item { width: 1; height: 10 }

            Text {
                visible: root.way
                width: Math.min(brand.px(380), corner.room)
                height: Math.max(brand.px(20), implicitHeight)
                wrapMode: Text.Wrap
                text: root.message.length > 0 ? root.message : keyboard.capsLock ? Words.t("Caps Lock is on.") : ""
                onTextChanged: said => { if (said.length > 0) Accessible.announce(said); }
                color: brand.warn
                font.family: brand.sans
                font.pixelSize: brand.px(13)
                leftPadding: brand.px(20)
            }
        }
    }

    // The names of the desktops there are, to read the chosen one from.
    Repeater {
        id: sessions
        model: sessionModel
        Item {
            required property int index
            required property string name
            readonly property bool chosen: index === root.sessionIndex
            onChosenChanged: if (chosen) root.sessionName = name
            Component.onCompleted: if (chosen) root.sessionName = name
            width: 0
            height: 0
        }
    }

    // What else a login has to offer, said quietly: at the lower right, or at
    // the top where the screen is too narrow to hold it beside the field.
    Flow {
        id: more
        visible: root.way && !root.tapping
        Keys.onEscapePressed: root.take()
        readonly property real all: {
            let sum = 0;
            for (const word of [desk, keys, sleep, again, off]) if (word.visible) sum += word.width;
            return sum;
        }
        readonly property bool beside: root.side * 2 + password.width + all <= root.width
        // (Each word has room of its own around it; the last one ends where everything here ends.)
        width: Math.min(Math.ceil(all) + 1, root.width - (root.side - off.reach) * 2)
        anchors.right: parent.right
        anchors.rightMargin: root.side - off.reach
        y: beside ? root.height - root.foot - height + off.drop : Math.max(4, root.foot / 2 - off.drop)

        Quiet {
            id: desk
            visible: sessions.count > 1
            text: root.sessionName
            Accessible.name: Words.t("Desktop: {name}", { name: text })
            onClicked: {
                root.sessionIndex = (root.sessionIndex + 1) % sessions.count;
                root.take();
            }
        }
        Quiet {
            id: keys
            visible: keyboard.layouts.length > 1
            text: keyboard.layouts.length > 0 ? keyboard.layouts[keyboard.currentLayout].longName : ""
            Accessible.name: Words.t("Keyboard: {name}", { name: text })
            onClicked: {
                keyboard.currentLayout = (keyboard.currentLayout + 1) % keyboard.layouts.length;
                root.take();
            }
        }
        Quiet {
            id: sleep
            visible: sddm.canSuspend
            text: Words.t("Sleep")
            onClicked: sddm.suspend()
        }
        Quiet {
            id: again
            visible: sddm.canReboot
            text: Words.t("Restart")
            onClicked: sddm.reboot()
        }
        Quiet {
            id: off
            visible: sddm.canPowerOff
            text: Words.t("Shut down")
            onClicked: sddm.powerOff()
        }
    }

    // SDDM shows the window before it gives it the keyboard. (What moves into
    // its place before then does so at once.)
    property bool there: false
    Timer {
        running: true
        interval: 200
        onTriggered: {
            root.there = true;
            if (root.way) root.take();
        }
    }

    Connections {
        target: sddm
        function onLoginFailed() {
            root.busy = false;
            root.message = Words.t("That password is not right. Try again.");
            password.clear();
            if (root.way) password.take();
        }
        function onLoginSucceeded() {
            corner.opacity = 0;
        }
    }
}
