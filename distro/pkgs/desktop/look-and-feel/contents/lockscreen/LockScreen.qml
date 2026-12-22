// Tlonix Lock Screen: deep night slate, the subtle spiral emblem, Inter &
// Cormorant clock and date, and a focused moon-gold unlock input.
// Compatible with Plasma 6 kscreenlocker (`authenticator`, `root.notification`,
// `root.viewVisible`, `kscreenlocker_userName`) with zero stock KDE chrome.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami

Item {
    id: root

    // Standard kscreenlocker contract properties & signals.
    property bool debug: false
    property string notification: ""
    property bool viewVisible: false
    signal clearPassword()
    signal notificationRepeated()

    LayoutMirroring.enabled: Application.layoutDirection === Qt.RightToLeft
    LayoutMirroring.childrenInherit: true

    implicitWidth: 1280
    implicitHeight: 800

    readonly property var auth: typeof authenticator !== "undefined" ? authenticator : null
    readonly property bool hasWallpaper: typeof wallpaper !== "undefined" && wallpaper !== null
    readonly property string userName: typeof kscreenlocker_userName !== "undefined" ? String(kscreenlocker_userName) : ""
    property string pendingPassword: ""
    property bool busy: false
    property var now: new Date()

    function handleMessage(msg) {
        if (!msg) return;
        const text = String(msg);
        if (!root.notification) {
            root.notification = text;
        } else if (root.notification.indexOf(text) >= 0) {
            root.notificationRepeated();
        } else {
            root.notification = root.notification + "\n" + text;
        }
        lockScreenRoot.uiVisible = true;
        notificationClearTimer.restart();
    }

    function submitPassword() {
        const secret = passwordInput.text;
        if (!root.auth) return;
        root.busy = true;
        if (root.auth.pamTimeout) {
            root.pendingPassword = secret;
        } else {
            root.auth.respond(secret);
        }
    }

    onClearPassword: {
        passwordInput.text = "";
        passwordInput.forceActiveFocus();
    }

    Timer {
        interval: 1000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: root.now = new Date()
    }

    Timer {
        id: notificationClearTimer
        interval: 3500
        onTriggered: root.notification = ""
    }

    Connections {
        target: root.auth
        enabled: root.auth !== null

        function onFailed(kind) {
            if (kind !== 0) return;
            root.busy = false;
            root.handleMessage("Unlocking failed");
            root.clearPassword();
            root.auth.startAuthenticating();
            shakeAnim.restart();
        }

        function onSucceeded() {
            root.busy = false;
            root.auth.stopAuthenticating();
            Qt.quit();
        }

        function onInfoMessageChanged() {
            root.handleMessage(root.auth.infoMessage);
        }

        function onErrorMessageChanged() {
            root.busy = false;
            root.handleMessage(root.auth.errorMessage);
        }

        function onPromptChanged() {
            root.handleMessage(root.auth.prompt);
        }

        function onPromptForSecretChanged() {
            root.busy = false;
            passwordInput.forceActiveFocus();
        }

        function onPamTimeoutChanged() {
            if (!root.auth.pamTimeout && root.pendingPassword.length > 0) {
                const secret = root.pendingPassword;
                root.pendingPassword = "";
                root.auth.respond(secret);
            }
        }
    }

    // Deep night slate veil: solid #040405 standalone, or translucent obsidian
    // glass over the live Tlonix Sky wallpaper when kscreenlocker provides one.
    Rectangle {
        anchors.fill: parent
        color: "#040405"
        opacity: root.hasWallpaper ? (lockScreenRoot.uiVisible ? 0.78 : 0.42) : 1.0
        Behavior on opacity {
            NumberAnimation {
                duration: Kirigami.Units.longDuration > 1 ? 420 : 0
                easing.type: Easing.InOutQuad
            }
        }
    }

    // Soft radial moon-gold aura behind the centre column when active.
    Rectangle {
        anchors.centerIn: centerColumn
        width: 520
        height: 520
        radius: 260
        color: Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.045)
        opacity: lockScreenRoot.uiVisible ? 1 : 0.35
        Behavior on opacity {
            NumberAnimation {
                duration: Kirigami.Units.longDuration > 1 ? 600 : 0
                easing.type: Easing.InOutQuad
            }
        }
    }

    MouseArea {
        id: lockScreenRoot
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: uiVisible ? Qt.ArrowCursor : Qt.BlankCursor

        property bool uiVisible: false
        property bool seenMove: false

        onPressed: {
            uiVisible = true;
            passwordInput.forceActiveFocus();
        }
        onPositionChanged: {
            if (seenMove) {
                uiVisible = true;
            }
            seenMove = true;
        }
        onUiVisibleChanged: {
            if (uiVisible) {
                if (Window.window) Window.window.requestActivate();
                passwordInput.forceActiveFocus();
                idleTimer.restart();
                if (root.auth) root.auth.startAuthenticating();
            } else {
                idleTimer.stop();
                if (root.auth) root.auth.stopAuthenticating();
            }
        }

        // Keep PAM authenticator armed while the unlock prompt is open.
        Timer {
            interval: 1000
            running: root.auth !== null && !root.auth.unlocked && lockScreenRoot.uiVisible
            repeat: true
            onTriggered: if (root.auth) root.auth.startAuthenticating()
        }

        // Return calmly to the minimal clock if left untouched with empty input.
        Timer {
            id: idleTimer
            interval: 15000
            onTriggered: {
                if (passwordInput.text.length === 0 && !root.busy) {
                    lockScreenRoot.uiVisible = false;
                }
            }
        }

        Keys.onEscapePressed: {
            if (uiVisible) {
                uiVisible = false;
                root.clearPassword();
                root.notification = "";
            }
        }

        Keys.onPressed: event => {
            uiVisible = true;
            passwordInput.forceActiveFocus();
            event.accepted = false;
        }
    }

    ColumnLayout {
        id: centerColumn
        anchors.centerIn: parent
        spacing: 14
        width: Math.min(parent.width - 64, 380)

        // Subtle Tlonix spiral emblem.
        Image {
            id: emblem
            Layout.alignment: Qt.AlignHCenter
            Layout.bottomMargin: 8
            readonly property real size: 68
            width: size
            height: size
            sourceSize.width: size * 2
            sourceSize.height: size * 2
            source: "images/emblem.png"
            smooth: true
            mipmap: true
            opacity: lockScreenRoot.uiVisible ? 0.68 : 0.38
            Behavior on opacity {
                NumberAnimation {
                    duration: Kirigami.Units.longDuration > 1 ? 450 : 0
                    easing.type: Easing.InOutQuad
                }
            }
            RotationAnimator on rotation {
                from: 0
                to: 360
                duration: 36000
                loops: Animation.Infinite
                running: Kirigami.Units.longDuration > 1
            }
        }

        // Minimal Inter clock.
        Text {
            Layout.alignment: Qt.AlignHCenter
            text: Qt.formatTime(root.now, "HH:mm")
            color: "#ece8df"
            font.family: "Inter"
            font.pixelSize: 72
            font.weight: Font.Light
            font.letterSpacing: 2.0
            renderType: Text.NativeRendering
        }

        // Poetic Cormorant date.
        Text {
            Layout.alignment: Qt.AlignHCenter
            Layout.bottomMargin: 18
            text: Qt.formatDate(root.now, "dddd, d MMMM")
            color: "#b4afa5"
            font.family: "Cormorant"
            font.pixelSize: 22
            font.letterSpacing: 1.4
            renderType: Text.NativeRendering
        }

        // Focused moon-gold unlock card.
        Item {
            id: unlockWrap
            Layout.fillWidth: true
            Layout.preferredHeight: unlockColumn.implicitHeight
            opacity: lockScreenRoot.uiVisible ? 1.0 : 0.0
            visible: opacity > 0.01

            Behavior on opacity {
                NumberAnimation {
                    duration: Kirigami.Units.longDuration > 1 ? 260 : 0
                    easing.type: Easing.InOutQuad
                }
            }

            SequentialAnimation {
                id: shakeAnim
                NumberAnimation { target: unlockColumn; property: "x"; to: -10; duration: 55; easing.type: Easing.InOutQuad }
                NumberAnimation { target: unlockColumn; property: "x"; to: 10; duration: 55; easing.type: Easing.InOutQuad }
                NumberAnimation { target: unlockColumn; property: "x"; to: -6; duration: 55; easing.type: Easing.InOutQuad }
                NumberAnimation { target: unlockColumn; property: "x"; to: 6; duration: 55; easing.type: Easing.InOutQuad }
                NumberAnimation { target: unlockColumn; property: "x"; to: 0; duration: 55; easing.type: Easing.InOutQuad }
            }

            ColumnLayout {
                id: unlockColumn
                width: parent.width
                spacing: 10

                Text {
                    visible: root.userName.length > 0
                    Layout.alignment: Qt.AlignHCenter
                    text: root.userName
                    color: "#c8c2b6"
                    font.family: "Inter"
                    font.pixelSize: 13
                    font.weight: Font.Medium
                    font.letterSpacing: 1.2
                    renderType: Text.NativeRendering
                }

                Rectangle {
                    id: fieldShell
                    Layout.fillWidth: true
                    Layout.preferredHeight: 46
                    radius: 12
                    color: Qt.rgba(11 / 255, 13 / 255, 18 / 255, 0.90)
                    border.width: 1
                    border.color: passwordInput.activeFocus
                        ? Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.78)
                        : Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.28)

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 16
                        anchors.rightMargin: 6
                        spacing: 8

                        Item {
                            Layout.fillWidth: true
                            Layout.fillHeight: true

                            Text {
                                anchors.verticalCenter: parent.verticalCenter
                                visible: passwordInput.text.length === 0
                                text: "Password"
                                color: "#6f6d74"
                                font.family: "Inter"
                                font.pixelSize: 14
                                renderType: Text.NativeRendering
                            }

                            TextInput {
                                id: passwordInput
                                anchors.fill: parent
                                verticalAlignment: TextInput.AlignVCenter
                                focus: true
                                enabled: !root.busy
                                echoMode: TextInput.Password
                                passwordCharacter: "\u2022"
                                color: "#ece8df"
                                selectionColor: Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.35)
                                selectedTextColor: "#ece8df"
                                font.family: "Inter"
                                font.pixelSize: 14
                                clip: true
                                cursorVisible: activeFocus && lockScreenRoot.uiVisible

                                onTextChanged: {
                                    if (text.length > 0) {
                                        lockScreenRoot.uiVisible = true;
                                        idleTimer.restart();
                                    }
                                }
                                onAccepted: {
                                    if (lockScreenRoot.uiVisible) {
                                        root.submitPassword();
                                    } else {
                                        lockScreenRoot.uiVisible = true;
                                    }
                                }
                            }
                        }

                        Rectangle {
                            id: unlockBtn
                            Layout.preferredWidth: 34
                            Layout.preferredHeight: 34
                            radius: 9
                            color: root.busy
                                ? Qt.rgba(232 / 255, 192 / 255, 122 / 255, 0.45)
                                : unlockMouse.pressed
                                    ? "#d4aa62"
                                    : unlockMouse.containsMouse
                                        ? "#f1cf8d"
                                        : "#e8c07a"

                            Text {
                                anchors.centerIn: parent
                                text: "\u2192"
                                color: "#040405"
                                font.family: "Inter"
                                font.pixelSize: 16
                                font.weight: Font.DemiBold
                                renderType: Text.NativeRendering
                            }

                            MouseArea {
                                id: unlockMouse
                                anchors.fill: parent
                                hoverEnabled: true
                                enabled: !root.busy
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.submitPassword()
                            }
                        }
                    }
                }

                Text {
                    visible: root.notification.length > 0
                    Layout.fillWidth: true
                    horizontalAlignment: Text.AlignHCenter
                    wrapMode: Text.Wrap
                    text: root.notification
                    color: "#e8b47a"
                    font.family: "Inter"
                    font.pixelSize: 12
                    renderType: Text.NativeRendering
                }
            }
        }
    }

    // Quiet prompt hint when resting on the clock alone.
    Text {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 36
        text: "Press any key to unlock"
        color: "#8e8a82"
        font.family: "Inter"
        font.pixelSize: 12
        font.letterSpacing: 0.8
        opacity: lockScreenRoot.uiVisible ? 0 : 0.65
        Behavior on opacity {
            NumberAnimation {
                duration: Kirigami.Units.longDuration > 1 ? 300 : 0
                easing.type: Easing.InOutQuad
            }
        }
        renderType: Text.NativeRendering
    }
}
