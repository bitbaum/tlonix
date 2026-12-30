// The login (pkgs/desktop/login) at every size of screen, with people who are
// not there: what SDDM hands it is made up here, under the names SDDM uses.
//   qml login.qml -- <folder for the pictures> [part/of]      (beside the theme's files)
// Whatever does not fit is written out, and it ends with 1. "2/3" does the
// second third of the rounds, so that three can run side by side.
import QtQuick
import QtQuick.Window
import "fits.js" as Fits

Window {
    id: stand
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property string out: args[0]
    visible: true
    color: "#1b2433"
    flags: Qt.FramelessWindowHint

    // ── what SDDM hands a login ──
    property bool primaryScreen: true
    property QtObject sddm: QtObject {
        signal loginFailed()
        signal loginSucceeded()
        property bool canSuspend: true
        property bool canReboot: true
        property bool canPowerOff: true
        property string asked: ""
        function login(who, secret, desk) { asked = who + " " + secret + " " + desk; }
        function suspend() {}
        function reboot() {}
        function powerOff() {}
    }
    property ListModel userModel: ListModel {
        property int lastIndex: 0
        property string lastUser: ""
    }
    property ListModel sessionModel: ListModel {
        property int lastIndex: 0
        ListElement { name: "Tlonix (Wayland)" }
        ListElement { name: "Plain Plasma" }
    }
    property ListModel screenModel: ListModel {}
    property QtObject keyboard: QtObject {
        property bool capsLock: false
        property int currentLayout: 0
        property var layouts: [{ longName: "Portuguese (Brazil, no dead keys)" }, { longName: "English (US)" }]
    }

    // ── the rounds ──
    readonly property var screens: [
        [1024, 600], [1024, 768], [1280, 800], [1366, 768], [1536, 864], [1920, 1080], [1440, 900],
        [2560, 1440], [3440, 1440], [3840, 2160], [1080, 1920], [720, 1280], [800, 600], [800, 480], [540, 960]
    ]
    readonly property var people: ({
        one: ["Maria"],
        eight: ["Maximiliane Hohenstein", "Bartholomew Featherstonehaugh", "Ana", "João Pedro", "Al", "Wilhelmine Müller", "Christopher Montgomery", "Li"],
        nobody: []
    })
    property var rounds: {
        const all = [];
        for (const size of screens) for (const who of ["one", "eight", "nobody"]) all.push({ w: size[0], h: size[1], who: who, tapped: false });
        for (const size of screens) all.push({ w: size[0], h: size[1], who: "eight", tapped: true, last: 6 });
        for (const size of screens) all.push({ w: size[0], h: size[1], who: "one", second: true });
        const part = String(Qt.application.arguments[Qt.application.arguments.indexOf("--") + 2] || "1/1").split("/").map(Number);
        return all.filter(function (round, i) { return i % part[1] === part[0] - 1; });
    }
    property int at: -1
    property int wrong: 0
    property var now: ({})

    Loader { id: place; anchors.fill: parent }
    function find(from, test) {
        for (const child of from.children) {
            if (test(child)) return child;
            const deeper = find(child, test);
            if (deeper) return deeper;
        }
        return null;
    }
    function next() {
        at += 1;
        if (at >= rounds.length) { console.info("login: " + rounds.length + " screens, " + wrong + " faults"); Qt.exit(wrong ? 1 : 0); return; }
        now = rounds[at];
        place.source = "";
        width = now.w; height = now.h;
        userModel.clear();
        people[now.who].forEach(function (name, i) { userModel.append({ name: "person" + i, realName: name }); });
        userModel.lastIndex = now.last || 0;
        userModel.lastUser = people[now.who].length ? "person" + (now.last || 0) : "";
        primaryScreen = !now.second;
        screenModel.clear();
        screenModel.append({ geometry: { x: 0, y: 0, width: now.w, height: now.h } });
        place.source = "Main.qml";
        const login = place.item;
        if (!login) { console.warn("the login did not load"); Qt.exit(2); return; }
        if (now.tapped) login.tapping = true;
        settle.restart();
    }
    Timer {
        id: settle
        interval: 320
        onTriggered: {
            const login = place.item, name = now.w + "x" + now.h + "-" + now.who + (now.tapped ? "-tapped" : "") + (now.second ? "-second" : "");
            // The message a wrong password brings, as long as it gets.
            if (!now.second) stand.sddm.loginFailed();
            // (Pressing the World is not a small thing; a hidden row is not there.)
            const said = Fits.faults(login, { finger: 44 });
            if (now.who === "eight") {
                const chosen = find(login, function (i) { return i.chosen === true && i.whole !== undefined; });
                if (!chosen) said.push("nobody is chosen");
                else if (!chosen.whole) said.push("whoever is chosen is not in sight");
            }
            if (now.tapped) {
                const field = find(login, function (i) { return i.secret === true; });
                const low = field.mapToItem(login, 0, field.height).y;
                if (low > login.height * 0.5) said.push("the keys to tap would cover the field: it ends at " + Math.round(low) + " of " + login.height);
                if (field.mapToItem(login, 0, 0).y < 0) said.push("the field is above the screen");
            }
            // Tab goes round: from the field, over the quiet words, back to the field.
            if (!now.second && !now.tapped) {
                const start = find(login, function (i) { return i.activeFocus && i.echoMode !== undefined; });
                let stop = start, steps = 0;
                do { stop = stop ? stop.nextItemInFocusChain(true) : null; steps += 1; } while (stop && stop !== start && steps < 40);
                if (!start) said.push("no field has the keyboard");
                else if (stop !== start || steps < 2) said.push("Tab does not come back to the field");
            }
            const way = find(login, function (i) { return i.secret === true; }).visible;
            if (way === !!now.second) said.push(now.second ? "a second screen shows the whole login" : "there is no way in");
            said.forEach(function (s) { console.warn("FAULT " + name + ": " + s); });
            wrong += said.length;
            // A picture of what is wrong, and of a few that are right.
            if (!said.length && !/^(1024x600|1366x768|1080x1920|800x480|3440x1440)-eight/.test(name) && !/^1920x1080/.test(name)) next();
            else login.grabToImage(function (r) { r.saveToFile(out + "/login-" + name + ".png"); next(); });
        }
    }
    Component.onCompleted: next()
}
