// The locked screen: the sky, the hour large at the lower left, and under it
// the one field that opens it. Brand, Face and Field are shared with the
// login (pkgs/desktop/shared), so the two are one shape.
//
// Left alone it is also the idle screen: the hour, the name of the World
// behind it, and every few minutes the next World. It comes after five minutes
// without a hand on the computer, and for the first minute any key or movement
// brings the desktop straight back, without a password (Plasma's grace time,
// set by the module). There is no program of its own for it: what guards the
// screen and what is lovely about it are one thing.
//
// It speaks Plasma 6's
// kscreenlocker (`authenticator`, `notification`, `viewVisible`,
// `kscreenlocker_userName`) and draws nothing of KDE's.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.private.keyboardindicator as KeyboardIndicator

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

    // The password goes to the checker when the checker has asked for it. A
    // person who types before that (waking the screen and typing at once) is
    // not made to type again: what they typed is held and handed over when
    // the question comes. Sent unasked, it would be dropped without a word.
    property bool asked: false

    function submitPassword() {
        if (!root.auth) return;
        root.busy = true;
        root.pendingPassword = passwordInput.text;
        root.handOver();
        if (root.pendingPassword.length > 0) {
            root.auth.startAuthenticating();
            patience.restart();
        }
    }

    function handOver() {
        if (!root.auth || root.pendingPassword.length === 0) return;
        if (!root.asked || root.auth.pamTimeout) return;
        const secret = root.pendingPassword;
        root.pendingPassword = "";
        root.asked = false;
        patience.stop();
        root.auth.respond(secret);
    }

    // Never stuck: if the checker has not asked within ten seconds, the field
    // is given back and says so.
    Timer {
        id: patience
        interval: 10000
        onTriggered: {
            root.pendingPassword = "";
            root.busy = false;
            root.handleMessage("That took too long. Please type your password again.");
            root.clearPassword();
        }
    }

    onClearPassword: {
        passwordInput.text = "";
        passwordInput.take();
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
            root.asked = false;
            patience.stop();
            root.handleMessage("That password is not right. Try again.");
            root.clearPassword();
            root.auth.startAuthenticating();
            shakeAnim.restart();
        }

        function onSucceeded() {
            root.busy = false;
            patience.stop();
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
            // (It also fires, with no question in it, when the checker is reset.)
            root.asked = String(root.auth.promptForSecret || "").length > 0;
            if (!root.asked) return;
            if (root.pendingPassword.length > 0) {
                root.handOver();
            } else {
                root.busy = false;
                passwordInput.take();
            }
        }

        function onPamTimeoutChanged() {
            root.handOver();
        }
    }

    // Any key at all, Shift alone included: the field has the keyboard, so
    // a key it has no use for comes up to here.
    Keys.onPressed: event => {
        if (event.key === Qt.Key_Escape && lockScreenRoot.uiVisible) {
            lockScreenRoot.uiVisible = false;
            root.clearPassword();
            root.notification = "";
            return;
        }
        lockScreenRoot.uiVisible = true;
        event.accepted = false;
    }

    // Left alone: on to the next World.
    readonly property int worldMinutes: {
        const set = typeof config !== "undefined" && config ? Number(config.worldMinutes) : NaN;
        return isNaN(set) ? 5 : set;
    }
    Timer {
        interval: Math.max(1, root.worldMinutes) * 60000
        running: root.worldMinutes > 0 && root.hasWallpaper && !lockScreenRoot.uiVisible
        repeat: true
        onTriggered: {
            if (typeof wallpaper.wander !== "function") return;
            wallpaper.wander();
            console.info("Tlonix idle screen: on to the next World");
        }
    }
    // Where Plasma puts the volume and the light while the screen is locked.
    Level {
        objectName: "onScreenDisplay"
        z: 10
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: Math.max(48, root.height * 0.1)
        width: implicitWidth
        height: implicitHeight
        opacity: 0
        visible: opacity > 0.01
        Behavior on opacity { NumberAnimation { duration: root.calm ? 0 : 200 } }
        function show() { opacity = 1; gone.restart(); }
        Timer { id: gone; interval: parent.timeout; onTriggered: parent.opacity = 0 }
    }

    Brand { id: brand }
    KeyboardIndicator.KeyState {
        id: capsLock
        key: Qt.Key_CapsLock
    }
    readonly property bool calm: Kirigami.Units.longDuration <= 1

    // Where no sky is drawn behind, the night's ground.
    Rectangle {
        anchors.fill: parent
        color: brand.ground
        visible: !root.hasWallpaper
    }
    // The sky stays whole above; toward the lower edge it darkens into the
    // ground, so the words sit on calm.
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

    MouseArea {
        id: lockScreenRoot
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: uiVisible ? Qt.ArrowCursor : Qt.BlankCursor

        property bool uiVisible: false
        property bool seenMove: false

        onPressed: {
            uiVisible = true;
            passwordInput.take();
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
                passwordInput.take();
                idleTimer.restart();
                if (root.auth) root.auth.startAuthenticating();
            } else {
                idleTimer.stop();
                root.asked = false;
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

        // Left alone with nothing typed, back to the hour alone.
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
            passwordInput.take();
            event.accepted = false;
        }
    }

    Column {
        id: corner
        anchors.left: parent.left
        anchors.bottom: parent.bottom
        anchors.leftMargin: Math.max(40, root.width * 0.07)
        anchors.bottomMargin: Math.max(48, root.height * 0.1)
        spacing: 0
        // A few points to one side or the other each minute, so that the hour
        // is not burnt into a screen it is shown on for long.
        readonly property int minute: root.now.getHours() * 60 + root.now.getMinutes()
        transform: Translate {
            x: lockScreenRoot.uiVisible ? 0 : 12 * Math.sin(corner.minute * 0.9)
            y: lockScreenRoot.uiVisible ? 0 : 10 * Math.sin(corner.minute * 0.55)
            Behavior on x { NumberAnimation { duration: root.calm ? 0 : 1500; easing.type: Easing.InOutQuad } }
            Behavior on y { NumberAnimation { duration: root.calm ? 0 : 1500; easing.type: Easing.InOutQuad } }
        }

        Face { unit: root.height }

        Item { width: 1; height: 26 }

        // One place, two states: the name of where one is looking, or the way in.
        Item {
            id: slot
            width: 380
            height: 96

            Text {
                anchors.left: parent.left
                anchors.top: parent.top
                anchors.topMargin: 14
                text: root.hasWallpaper && wallpaper.placeName ? String(wallpaper.placeName) : ""
                textFormat: Text.PlainText
                color: brand.inkFaint
                font.family: brand.serif
                font.pixelSize: 19
                opacity: lockScreenRoot.uiVisible ? 0 : 1
                Behavior on opacity { NumberAnimation { duration: root.calm ? 0 : 260 } }
            }

            Column {
                id: unlockColumn
                width: parent.width
                spacing: 10
                opacity: lockScreenRoot.uiVisible ? 1 : 0
                visible: opacity > 0.01
                Behavior on opacity { NumberAnimation { duration: root.calm ? 0 : 260 } }

                SequentialAnimation {
                    id: shakeAnim
                    NumberAnimation { target: unlockColumn; property: "x"; to: -10; duration: 55 }
                    NumberAnimation { target: unlockColumn; property: "x"; to: 10; duration: 55 }
                    NumberAnimation { target: unlockColumn; property: "x"; to: -6; duration: 55 }
                    NumberAnimation { target: unlockColumn; property: "x"; to: 0; duration: 55 }
                }

                Field {
                    id: passwordInput
                    width: Math.min(360, root.width - corner.anchors.leftMargin * 2)
                    placeholder: root.userName.length > 0 ? root.userName + "’s password" : "Password"
                    busy: root.busy
                    onTextChanged: {
                        if (text.length > 0) {
                            lockScreenRoot.uiVisible = true;
                            idleTimer.restart();
                        }
                    }
                    onSubmitted: {
                        if (lockScreenRoot.uiVisible) {
                            root.submitPassword();
                        } else {
                            lockScreenRoot.uiVisible = true;
                        }
                    }
                }

                Text {
                    width: parent.width
                    wrapMode: Text.Wrap
                    visible: text.length > 0
                    text: root.notification.length > 0 ? root.notification : capsLock.locked ? "Caps Lock is on." : ""
                    color: brand.warn
                    font.family: brand.sans
                    font.pixelSize: 13
                    leftPadding: 20
                }
            }
        }
    }
}
