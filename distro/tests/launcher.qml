// The launcher's sheet (plasmoids/com.tlonix.launcher) at every size of
// screen, with programs that are not there.
//   qml launcher.qml -- <folder for the pictures> [part/of]      (beside the widget's files)
// Whatever does not fit is written out, and it ends with 1.
import QtQuick
import QtQuick.Layouts
import QtQuick.Window
import "fits.js" as Fits
import "shop.js" as Shop
import "words.js" as Words

Window {
    id: stand
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property string out: args[0]
    visible: true
    color: "#1b2433"
    flags: Qt.FramelessWindowHint
    Brand { id: brand }

    // ── what Plasma's models hand it ──
    component Some: ListModel {
        property var ran: []
        function trigger(index, action, argument) { ran.push(index); return false; }
    }
    Some { id: mine }
    Some { id: recent }
    Some { id: all }
    Some { id: hits }
    Some { id: ends }
    property QtObject launcher: QtObject {
        property bool expanded: true
        property rect room
        property string asked: ""
        property var lately: recent
        property var endings: ends
        property QtObject programs: QtObject {
            property var favoritesModel: mine
            signal refreshed()
            function refresh() {}
            function modelForRow(n) { return all; }
        }
        property QtObject finder: QtObject {
            property string query: ""
            readonly property int count: query.length > 0 ? 1 : 0
            function modelForRow(n) { return hits; }
        }
        function virgil(words) { asked = String(words); }
    }
    readonly property var names: ["Files", "Terminal", "Virgil", "Klangy", "System Settings", "KDE Partition Manager", "Calculator", "Donaudampfschifffahrtsgesellschaft", "Web"]
    function put(into, count, first) {
        for (let i = 0; i < count; i++)
            into.append({ display: first ? first + " " + i : names[i % names.length], decoration: "folder", description: "What this program is for, in one line that may well be long", favoriteId: "p" + i });
    }
    function fill() {
        put(mine, 6);
        put(recent, 8, "Shopping list");
        put(all, 40);
        // (Plasma's own words for them; what is shown in English is ours.)
        const ways = { "lock-screen": "Lock", "logout": "Log out", "save-session": "Save", "suspend": "Sleep", "reboot": "Restart", "shutdown": "Shut down" };
        for (const id in ways) ends.append({ favoriteId: id, display: Words.of(ways[id]) });
        if (!Shop.apps.length) Shop.apps = [{ name: "Telegram", summary: "Messages", web: false, keys: ["telegram"] }];
    }

    // ── the rounds ──
    readonly property var screens: [
        [1024, 600], [1024, 768], [1280, 800], [1366, 768], [1536, 864], [1920, 1080],
        [2560, 1440], [3440, 1440], [1080, 1920], [720, 1280], [800, 600], [800, 480], [540, 960]
    ]
    property var rounds: {
        const some = [];
        for (const size of screens) for (const what of ["first", "least", "found", "telegram"]) some.push({ w: size[0], h: size[1], what: what });
        const part = String(args[1] || "1/1").split("/").map(Number);
        return some.filter((round, i) => i % part[1] === part[0] - 1);
    }
    property int at: -1
    property int wrong: 0
    property var now: ({})

    Rectangle { anchors.fill: place; color: brand.glass; radius: brand.radius }
    Loader { id: place; x: 8; y: 8 }
    function next() {
        at += 1;
        if (at >= rounds.length) { console.info("launcher: " + rounds.length + " rounds, " + wrong + " faults"); Qt.exit(wrong ? 1 : 0); return; }
        now = rounds[at];
        width = now.w; height = now.h;
        // The bar takes two and a half lines and the air under it.
        launcher.room = Qt.rect(0, 0, now.w, now.h - brand.px(48));
        hits.clear();
        if (now.what === "found") put(hits, 9);
        place.source = "";
        place.setSource("Sheet.qml", { launcher: launcher });
        const sheet = place.item;
        if (!sheet) { console.warn("the sheet did not load"); Qt.exit(2); return; }
        const least = now.what === "least";
        sheet.width = least ? sheet.Layout.minimumWidth : sheet.Layout.preferredWidth;
        sheet.height = least ? sheet.Layout.minimumHeight : sheet.Layout.preferredHeight;
        launcher.finder.query = "";
        if (now.what === "found" || now.what === "telegram") {
            for (const child of sheet.children) for (const line of child.children) if (line.echoMode !== undefined) line.text = now.what;
        }
        settle.restart();
    }
    // With the arrows down through everything: whatever is chosen can be seen.
    function walk(sheet, said) {
        for (let n = 0; n < 60; n++) {
            sheet.step(0, 1);
            const tile = sheet.part(sheet.where).view.itemAt(sheet.at);
            const top = tile.mapToItem(sheet, 0, 0).y;
            if (top < -1 || top + tile.height > sheet.height) { said.push("chosen with the arrows and not in sight: " + sheet.where + " " + sheet.at); return; }
        }
        if (sheet.where !== "all" || sheet.at !== 39) said.push("the arrows end at " + sheet.where + " " + sheet.at);
        // And with Tab from the line, round to it again: the star, "Get more", and five ways to leave.
        const line = sheet.nextItemInFocusChain(true), names = [];
        for (let one = line.nextItemInFocusChain(true); one && one !== line && names.length < 20; one = one.nextItemInFocusChain(true)) names.push(one.text || "star");
        for (const word of ["star", ...["Get more", "Lock", "Log out", "Sleep", "Restart", "Shut down"].map(Words.of)])
            if (names.indexOf(word) < 0) said.push("Tab does not reach " + word + " (" + names + ")");
    }
    Timer {
        id: settle
        interval: 300
        onTriggered: {
            const sheet = place.item, name = now.w + "x" + now.h + "-" + now.what;
            const said = Fits.faults(sheet, { finger: 44 });
            if (sheet.width > launcher.room.width - 16 || sheet.height > launcher.room.height - 16) said.push("the sheet reaches over the bar: " + sheet.width + "x" + sheet.height);
            if (now.what === "telegram" && sheet.wish !== "Get Telegram") said.push("nothing is offered for Telegram: " + sheet.wish);
            // Virgil is asked in his words, the person reads theirs; and who cannot see it is told.
            if (now.what === "telegram" && (sheet.wished !== Words.t("Get {name}", { name: "Telegram" }) || sheet.chosenTitle !== sheet.wished)) said.push("it is offered as " + sheet.wished + ", told as " + sheet.chosenTitle);
            const done = () => {
                if (now.what === "first") walk(sheet, said);
                said.forEach(s => console.warn("FAULT " + name + ": " + s));
                wrong += said.length;
                next();
            };
            if (said.length || /^(1024x600|1920x1080|720x1280|800x480)-/.test(name)) sheet.grabToImage(r => { r.saveToFile(out + "/launcher-" + name + ".png"); done(); });
            else done();
        }
    }
    Component.onCompleted: { fill(); next(); }
}
