// The locked screen (pkgs/desktop/lockscreen) at every size of screen: resting,
// with the way in open, with much that waits and with nothing.
//   qml lockscreen.qml -- <folder for the pictures> [part/of]      (beside the locked screen's files)
// Whatever does not fit is written out, and it ends with 1. What waits comes to
// it the way it does on a computer: from the desktop's file of three numbers.
import QtCore
import QtQuick
import QtQuick.Window
import "fits.js" as Fits

Window {
    id: stand
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property string out: args[0]
    visible: true
    color: "#8fb4d8"
    flags: Qt.FramelessWindowHint

    Settings { id: desktop; location: StandardPaths.writableLocation(StandardPaths.RuntimeLocation) + "/tlonix-waiting.ini" }

    readonly property var screens: [
        [1024, 600], [1024, 768], [1280, 800], [1366, 768], [1536, 864], [1920, 1080], [1440, 900],
        [2560, 1440], [3440, 1440], [3840, 2160], [1080, 1920], [720, 1280], [800, 600], [800, 480], [540, 960]
    ]
    property var rounds: {
        const all = [];
        for (const size of screens) for (const what of ["resting", "open", "wrong", "quiet", "old"]) all.push({ w: size[0], h: size[1], what: what });
        const part = String(args[1] || "1/1").split("/").map(Number);
        return all.filter((round, i) => i % part[1] === part[0] - 1);
    }
    property int at: -1
    property int wrong: 0
    property var now: ({})
    Loader { id: place; anchors.fill: parent }
    function find(from, test) {
        for (const child of from.children) { const it = test(child) ? child : find(child, test); if (it) return it; }
        return null;
    }
    function next() {
        at += 1;
        if (at >= rounds.length) { console.info("lockscreen: " + rounds.length + " screens, " + wrong + " faults"); Qt.exit(wrong ? 1 : 0); return; }
        now = rounds[at];
        place.source = "";
        width = now.w; height = now.h;
        const none = now.what === "quiet";
        desktop.setValue("waits", none ? 0 : 2);
        desktop.setValue("works", none ? 0 : 1);
        desktop.setValue("messages", none ? 0 : 128);
        desktop.setValue("at", Date.now() - (now.what === "old" ? 600000 : 0));
        desktop.sync();
        place.source = "LockScreen.qml";
        const lock = place.item;
        if (!lock) { console.warn("the locked screen did not load"); Qt.exit(2); return; }
        if (now.what !== "resting") find(lock, i => i.uiVisible !== undefined).uiVisible = true;
        if (now.what === "wrong") lock.handleMessage("That took too long. Please type your password again.");
        settle.restart();
    }
    Timer {
        id: settle
        interval: 480
        onTriggered: {
            const lock = place.item, name = now.w + "x" + now.h + "-" + now.what, said = Fits.faults(lock, { finger: 44, whole: i => i.uiVisible !== undefined });
            // (Under everything lies one area as large as the screen: a press anywhere wakes it.)
            const news = find(lock, i => i.waits !== undefined), wants = now.what !== "quiet" && now.what !== "old";
            if (news.any !== wants) said.push(wants ? "what waits is not told" : "it tells what is not so");
            if (wants && now.h >= 600 && !news.visible) said.push("what waits is not seen");
            if (now.what !== "resting" && !find(lock, i => i.secret === true).visible) said.push("there is no way in");
            said.forEach(s => console.warn("FAULT " + name + ": " + s));
            wrong += said.length;
            if (!said.length && !/^(1024x600|1920x1080|1080x1920|800x480|3440x1440)-(resting|open)/.test(name)) next();
            else stand.contentItem.grabToImage(r => { r.saveToFile(out + "/lock-" + name + ".png"); next(); });
        }
    }
    Component.onCompleted: next()
}
