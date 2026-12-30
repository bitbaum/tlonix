// The locked screen: the sky, the hour large at the lower left, and under it
// the one field that opens it. Brand, Face and Field are shared with the
// login (pkgs/desktop/shared), so the two are one shape. Over the field: how
// many helpers wait and how many messages came, in numbers, never what they say
// (News.qml). With the field: what plays, and the battery.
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
import QtQuick.Shapes
import org.kde.kirigami as Kirigami
import org.kde.plasma.private.keyboardindicator as KeyboardIndicator
import org.kde.plasma.workspace.keyboardlayout as Keyboards
import "words.js" as Words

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
        // (Every screen has this picture of its own; the way in opens on the
        // one somebody is at, not on all of them.)
        if (Window.active || Application.screens.length < 2) lockScreenRoot.uiVisible = true;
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
            root.handleMessage(Words.t("That took too long. Please type your password again."));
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
            root.handleMessage(Words.t("That password is not right. Try again."));
            root.clearPassword();
            root.auth.startAuthenticating();
            if (!root.calm) shakeAnim.restart();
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
    // What stands at the edges keeps this far from them.
    readonly property real side: Math.max(brand.finger, width * 0.07)
    readonly property real foot: Math.max(48, height * 0.1)

    // Where Plasma puts the volume and the light while the screen is locked:
    // below, in the middle; on a screen so narrow that it would lie over the
    // field, above.
    Level {
        objectName: "onScreenDisplay"
        z: 10
        readonly property bool beside: (root.width - width) / 2 >= root.side + slot.width + 24
        anchors.horizontalCenter: parent.horizontalCenter
        y: beside && !root.tapping ? root.height - root.foot - height : root.foot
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
    // The keys to tap are up, over the lower half: the words move above it.
    readonly property bool tapping: Keyboards.KWinVirtualKeyboard.visible

    // Where no sky is drawn behind, the night's ground.
    Rectangle {
        anchors.fill: parent
        color: brand.ground
        visible: !root.hasWallpaper
    }
    // The words sit on calm: it is darker behind them, at the lower left, and the
    // World stays itself everywhere else. With the way in open the rest of the
    // lower edge darkens too, for what stands at the right.
    readonly property color dark: brand.ground
    Item {
        anchors.fill: parent
        Item {
            id: shade
            readonly property real reach: Math.min(root.width * 1.25, root.height * 1.5)
            width: reach; height: reach
            x: -reach / 2; y: root.height - reach * 0.62
            // (Around the words, and gone before the middle of a wide screen.)
            Shape {
                anchors.fill: parent
                ShapePath {
                    strokeWidth: -1
                    fillGradient: RadialGradient {
                        centerX: shade.reach / 2 + root.side; centerY: shade.reach / 2; centerRadius: shade.reach / 2
                        focalX: centerX; focalY: centerY
                        GradientStop { position: 0; color: Qt.alpha(root.dark, 0.72) }
                        GradientStop { position: 0.45; color: Qt.alpha(root.dark, 0.5) }
                        GradientStop { position: 1; color: Qt.alpha(root.dark, 0) }
                    }
                    PathRectangle { width: shade.reach + root.side; height: shade.reach }
                }
            }
        }
        Rectangle {
            anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
            height: parent.height * 0.5
            opacity: lockScreenRoot.uiVisible ? 1 : 0.35
            Behavior on opacity { NumberAnimation { duration: root.calm ? 0 : 400 } }
            gradient: Gradient {
                GradientStop { position: 0; color: Qt.alpha(root.dark, 0) }
                GradientStop { position: 1; color: Qt.alpha(root.dark, 0.72) }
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
            if (root.tapping) Keyboards.KWinVirtualKeyboard.active = false;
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
                if (root.tapping) Keyboards.KWinVirtualKeyboard.active = false;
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
        anchors.leftMargin: root.side
        anchors.bottomMargin: low
        Behavior on anchors.bottomMargin { NumberAnimation { duration: root.calm ? 0 : 260; easing.type: Easing.OutCubic } }
        spacing: 0
        readonly property real low: root.tapping ? root.height * 0.5 : root.foot
        // What is left above the way in. The hour steps aside only where it
        // has no room: a low screen, large letters, the keys to tap.
        readonly property real above: root.height - low - slot.height - brand.px(26) - (news.visible ? news.height + brand.px(20) : 0) - (more.visible && !more.beside ? more.y + more.height : 12)
        // A few points to one side or the other each minute, so that the hour
        // is not burnt into a screen it is shown on for long.
        readonly property int minute: root.now.getHours() * 60 + root.now.getMinutes()
        transform: Translate {
            x: lockScreenRoot.uiVisible ? 0 : 12 * Math.sin(corner.minute * 0.9)
            y: lockScreenRoot.uiVisible ? 0 : 10 * Math.sin(corner.minute * 0.55)
            Behavior on x { NumberAnimation { duration: root.calm ? 0 : 1500; easing.type: Easing.InOutQuad } }
            Behavior on y { NumberAnimation { duration: root.calm ? 0 : 1500; easing.type: Easing.InOutQuad } }
        }

        Face {
            unit: root.height
            wide: root.width
            visible: tall <= corner.above
        }

        Item { width: 1; height: brand.px(26) }

        News { id: news; width: slot.width; visible: any && root.height >= 560; bottomPadding: brand.px(20) }

        // One place, two states: the name of where one is looking, or the way in.
        Item {
            id: slot
            width: Math.min(brand.px(380), root.width - root.side * 2)
            height: Math.max(brand.px(96), unlockColumn.implicitHeight)

            Text {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.topMargin: brand.px(14)
                elide: Text.ElideRight
                text: root.hasWallpaper && wallpaper.placeName ? String(wallpaper.placeName) : ""
                textFormat: Text.PlainText
                color: brand.ink
                font.family: brand.serif
                font.pixelSize: Math.round(Math.max(brand.px(19), Math.min(root.height, root.width) * 0.018))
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
                    width: Math.min(implicitWidth, slot.width)
                    placeholder: root.userName.length > 0 ? Words.t("{name}’s password", { name: root.userName }) : Words.t("Password")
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
                    text: root.notification.length > 0 ? root.notification : capsLock.locked ? Words.t("Caps Lock is on.") : ""
                    onTextChanged: said => { if (said.length > 0) Accessible.announce(said); }
                    color: brand.warn
                    font.family: brand.sans
                    font.pixelSize: brand.px(13)
                    leftPadding: brand.px(20)
                }
            }
        }
    }

    // What plays, and the battery: each by itself, so that a part of Plasma's that
    // is not here, or has changed, never keeps anybody from their computer.
    Column {
        id: aside
        readonly property bool fits: more.beside && root.side * 2 + slot.width + brand.px(40) + width <= root.width && root.height >= 560
        anchors.right: parent.right
        anchors.rightMargin: root.side
        width: Math.min(brand.px(320), root.width * 0.3)
        y: root.height - root.foot - height - (language.visible || tap.visible ? more.height : 0)
        spacing: brand.px(8)
        opacity: lockScreenRoot.uiVisible && !root.tapping ? 1 : 0
        visible: opacity > 0.01 && fits
        Behavior on opacity { NumberAnimation { duration: root.calm ? 0 : 260 } }
        Loader { source: "Playing.qml"; width: parent.width; visible: status === Loader.Ready && item.there; onLoaded: item.pressed.connect(() => { idleTimer.restart(); passwordInput.take(); }) }
        Loader { source: "Battery.qml"; anchors.right: parent.right; visible: status === Loader.Ready && item.there }
    }

    // Which keyboard the password is typed on, for somebody who has two; and
    // keys to tap, where the computer has them (a finger on the field brings
    // them up by itself, one on the sky sends them away). Said quietly at the
    // lower right, with the field; above where the screen is narrow.
    Row {
        id: more
        readonly property bool beside: root.side * 2 + slot.width + width <= root.width
        anchors.right: parent.right
        anchors.rightMargin: root.side - language.reach
        y: beside ? root.height - root.foot - height + language.drop : Math.max(4, root.foot / 2 - language.drop)
        opacity: lockScreenRoot.uiVisible && !root.tapping ? 1 : 0
        visible: opacity > 0.01
        Behavior on opacity { NumberAnimation { duration: root.calm ? 0 : 260 } }

        Keyboards.KeyboardLayout { id: layouts }
        Quiet {
            id: tap
            visible: Keyboards.KWinVirtualKeyboard.available
            text: Words.t("Keys to tap")
            onClicked: {
                passwordInput.take();
                Keyboards.KWinVirtualKeyboard.forceActivate();
            }
        }
        Quiet {
            id: language
            visible: layouts.layoutsList.length > 1
            text: visible ? layouts.layoutsList[layouts.layout].longName : ""
            Accessible.name: Words.t("Keyboard: {name}", { name: text })
            onClicked: {
                layouts.switchToNextLayout();
                passwordInput.take();
            }
        }
    }
}
