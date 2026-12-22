// The login: the same sky, hour and field as the locked screen
// (pkgs/desktop/shared), with who is logging in above the field. What a
// login must also offer sits quietly at the lower right: which desktop, which
// keyboard, restart, shut down. It speaks SDDM's own objects (sddm,
// userModel, sessionModel, keyboard, screenModel) and nothing else.
import QtQuick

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

    LayoutMirroring.enabled: Application.layoutDirection === Qt.RightToLeft
    LayoutMirroring.childrenInherit: true

    function go() {
        const who = root.typedName ? nameField.text : root.userName;
        if (!who) {
            root.message = "Type your name first.";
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
        anchors.leftMargin: Math.max(40, root.width * 0.07)
        anchors.bottomMargin: Math.max(48, root.height * 0.1)
        spacing: 0

        Face { unit: root.height }

        Item { width: 1; height: 26 }

        // Who: every person of this computer, the one logging in lit.
        Row {
            spacing: 22
            visible: people.count > 0
            Repeater {
                id: people
                model: userModel
                Text {
                    required property int index
                    required property string name
                    required property string realName
                    readonly property bool chosen: index === root.userIndex
                    text: realName.length > 0 ? realName : name
                    color: chosen ? brand.ink : brand.inkFaint
                    font.family: brand.serif
                    font.italic: true
                    font.pixelSize: 26
                    onChosenChanged: if (chosen) root.userName = name
                    Component.onCompleted: if (chosen) root.userName = name
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            root.userIndex = parent.index;
                            root.message = "";
                            password.clear();
                            password.take();
                        }
                    }
                }
            }
        }

        Item { width: 1; height: 12 }

        Field {
            id: nameField
            visible: root.typedName
            width: Math.min(360, root.width - corner.anchors.leftMargin * 2)
            placeholder: "Your name"
            secret: false
            busy: root.busy
            onSubmitted: password.take()
        }

        Item { width: 1; height: root.typedName ? 10 : 0 }

        Field {
            id: password
            width: Math.min(360, root.width - corner.anchors.leftMargin * 2)
            placeholder: "Password"
            busy: root.busy
            onSubmitted: root.go()
        }

        Item { width: 1; height: 10 }

        Text {
            width: 380
            height: 20
            wrapMode: Text.Wrap
            text: root.message.length > 0 ? root.message : keyboard.capsLock ? "Caps Lock is on." : ""
            color: brand.warn
            font.family: brand.sans
            font.pixelSize: 13
            leftPadding: 20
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

    // What else a login has to offer, said quietly.
    Row {
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.rightMargin: Math.max(40, root.width * 0.07)
        anchors.bottomMargin: Math.max(48, root.height * 0.1)
        spacing: 26

        component Quiet: Text {
            id: quiet
            signal clicked()
            // (An inline component does not see the ids around it.)
            readonly property Brand look: Brand {}
            color: area.containsMouse ? look.ink : look.inkSoft
            font.family: look.sans
            font.pixelSize: 14
            MouseArea {
                id: area
                anchors.fill: parent
                anchors.margins: -8
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: quiet.clicked()
            }
        }

        Quiet {
            visible: sessions.count > 1
            text: root.sessionName
            onClicked: root.sessionIndex = (root.sessionIndex + 1) % sessions.count
        }
        Quiet {
            visible: keyboard.layouts.length > 1
            text: keyboard.layouts.length > 0 ? keyboard.layouts[keyboard.currentLayout].longName : ""
            onClicked: keyboard.currentLayout = (keyboard.currentLayout + 1) % keyboard.layouts.length
        }
        Quiet {
            visible: sddm.canSuspend
            text: "Sleep"
            onClicked: sddm.suspend()
        }
        Quiet {
            visible: sddm.canReboot
            text: "Restart"
            onClicked: sddm.reboot()
        }
        Quiet {
            visible: sddm.canPowerOff
            text: "Shut down"
            onClicked: sddm.powerOff()
        }
    }

    // SDDM shows the window before it gives it the keyboard.
    Timer {
        running: true
        interval: 200
        onTriggered: root.typedName ? nameField.take() : password.take()
    }

    Connections {
        target: sddm
        function onLoginFailed() {
            root.busy = false;
            root.message = "That password is not right. Try again.";
            password.clear();
            password.take();
        }
        function onLoginSucceeded() {
            corner.opacity = 0;
        }
    }
}
