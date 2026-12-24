// The notices (plasmoids/com.tlonix.notices), as they happen and afterwards,
// at every size of screen, with things nobody said.
//   qml notices.qml -- <folder for the pictures> [part/of]      (beside the widget's files)
// Whatever does not fit is written out, and it ends with 1.
import QtQuick
import QtQuick.Layouts
import QtQuick.Window
import org.kde.notificationmanager as Manager
import "fits.js" as Fits

Window {
    id: stand
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property string out: args[0]
    visible: true
    color: "#1b2433"
    flags: Qt.FramelessWindowHint
    Brand { id: brand }

    // ── what Plasma's service hands them ──
    ListModel {
        id: told
        property int expiredNotificationsCount: count
        property var heard: []
        function stopTimeout(at) {}
        function startTimeout(id) {}
        function playSoundHint(at) {}
        function expire(at) { heard.push("expired " + at.row); }
        function close(at) { heard.push("closed " + at.row); }
        function invokeAction(at, name, keep) { heard.push(name); }
        function invokeDefaultAction(at, keep) { heard.push("default"); }
    }
    property QtObject rules: QtObject {
        property int popupTimeout: 60000
        property bool permanentJobPopups: true
        function registerKnownApplication(entry) {}
        function save() {}
    }
    // (A list inside a ListModel becomes another ListModel; this reads the same as one.)
    function listed(words) { const all = { length: words.length }; words.forEach((w, i) => { all[i] = w; }); return all; }
    function tell(more) {
        told.append(Object.assign({
            type: Manager.Notifications.NotificationType, urgency: Manager.Notifications.NormalUrgency,
            applicationName: "Files", applicationIconName: "", iconName: "folder", summary: "Copied 3 files", body: "to Documents",
            created: new Date(), updated: new Date(NaN), closable: true, dismissable: false, expired: false, resident: false, timeout: 0, notificationId: told.count + 1,
            hasDefaultAction: true, hasReplyAction: false, desktopEntry: "", notifyRcName: "", originName: "", read: false, percentage: 0, jobState: 0,
            suspendable: false, killable: false, actionNames: listed([]), actionLabels: listed([])
        }, more));
    }
    function fill() {
        tell({});
        tell({ applicationName: "Virgil", summary: "Three updates are ready", body: long,
               actionNames: listed(["look", "later", "never"]), actionLabels: listed(["Look", "Tomorrow morning", "OK"]) });
        tell({ type: Manager.Notifications.JobType, applicationName: "A program with a very long name indeed", summary: "Copying a film", body: "", percentage: 40, jobState: Manager.Notifications.JobStateRunning, suspendable: true, killable: true, hasDefaultAction: false });
        tell({ urgency: Manager.Notifications.CriticalUrgency, summary: "A title that is much longer than a title should ever be allowed to be in a notice on this desktop", body: "Short.", hasReplyAction: true });
    }

    // ── the rounds ──
    readonly property var screens: [
        [1024, 600], [1024, 768], [1280, 800], [1366, 768], [1536, 864], [1920, 1080],
        [2560, 1440], [3440, 1440], [1080, 1920], [720, 1280], [800, 600], [800, 480], [540, 960]
    ]
    property var rounds: {
        const some = [];
        for (const size of screens) for (const what of ["pile", "more", "answer", "history", "quiet"]) some.push({ w: size[0], h: size[1], what: what });
        const part = String(args[1] || "1/1").split("/").map(Number);
        return some.filter((round, i) => i % part[1] === part[0] - 1);
    }
    property int at: -1
    property int wrong: 0
    property var now: ({})
    // One notice in use, the second or the last: read to the end, or answered.
    readonly property bool piled: ["pile", "more", "answer"].includes(now.what)
    readonly property int used: now.what === "more" ? 1 : now.what === "answer" ? 3 : -1
    readonly property string long: "They were built and tried. Nothing changes until you restart, and you can go back to the system of today from the start menu at any time. This sentence is here so that there are more lines than anybody wants to read in a notice, and then a few more."
    readonly property real room: now.h - brand.px(28) - brand.px(56) - 40

    Item {
        id: ground
        anchors.fill: parent
        Rectangle { anchors.fill: place; visible: !stand.piled; color: brand.glass; radius: brand.radius }
        Loader { id: place; x: stand.piled ? stand.width - width - 20 : 8; y: stand.piled ? brand.px(28) + 20 : 8 }
    }
    function next() {
        at += 1;
        if (at >= rounds.length) { console.info("notices: " + rounds.length + " rounds, " + wrong + " faults"); Qt.exit(wrong ? 1 : 0); return; }
        place.source = "";
        now = rounds[at];
        width = now.w; height = now.h;
        told.setProperty(1, "body", now.what === "more" ? Array(8).fill(long).join(" ") : long);
        if (piled) place.setSource("Pile.qml", { source: told, rules: rules, forward: () => false, now: new Date(), still: true, spread: now.w - 40, room: Qt.binding(() => stand.room) });
        else {
            place.setSource("History.qml", { source: told, now: new Date(), quiet: now.what === "quiet", until: now.what === "quiet" ? new Date(Date.now() + 3600000) : null });
            // (In the tray Plasma gives it 24 lines each way, or what the screen has.)
            if (place.item) { place.item.width = Math.min(brand.px(432), now.w - 48); place.item.height = Math.min(brand.px(380), now.h - brand.px(110)); }
        }
        if (!place.item) { console.warn("it did not load: " + now.what); Qt.exit(2); return; }
        if (used >= 0) {
            const card = cards(place.item).find(c => c.index === used);
            if (now.what === "more") card.whole = true; else card.answering = true;
        }
        settle.restart();
    }
    // The card itself is pressed where nothing in it is, so what is in it may lie over that.
    function whole(area) { return area.parent.lines !== undefined && area.parent.pressable !== undefined; }
    function cards(from) {
        let some = [];
        for (const child of from.children) some = some.concat(child.closing !== undefined ? [child] : cards(child));
        return some;
    }
    Timer {
        id: settle
        interval: 320
        onTriggered: {
            const part = place.item, name = now.w + "x" + now.h + "-" + now.what;
            for (const card of cards(part)) card.held = true; // as after a finger: the way to close it is there
            // (What waits lies below the pile's window, which cuts it off.)
            part.clip = true;
            const said = Fits.faults(stand.piled ? ground : part, { finger: 44, whole: whole });
            if (stand.used >= 0) {
                const card = cards(part).find(c => c.index === stand.used), top = card.mapToItem(part, 0, 0).y;
                if (top < -1 || top + card.height > part.height + 1) said.push("the notice in use is out of sight: " + Math.round(top) + " to " + Math.round(top + card.height) + " in " + Math.round(part.height));
                if (now.what === "answer" && !card.open) said.push("there is no line for the answer");
            }
            if (stand.piled) {
                if (part.height > stand.room + 1) said.push("the pile is " + Math.round(part.height) + " tall, and there is room for " + Math.round(stand.room));
                if (part.seen.count < 1) said.push("no notice is seen");
                if (now.what === "pile" && now.w === 1920 && brand.text === 1 && part.seen.count !== told.count) said.push("only " + part.seen.count + " notices are seen on a large screen");
            }
            const done = () => {
                said.forEach(s => console.warn("FAULT " + name + ": " + s));
                wrong += said.length;
                next();
            };
            if (said.length || /^(1024x600|1920x1080|800x480)-/.test(name)) ground.grabToImage(r => { r.saveToFile(out + "/notices-" + name + ".png"); done(); });
            else done();
        }
    }
    Component.onCompleted: { fill(); next(); }
}
