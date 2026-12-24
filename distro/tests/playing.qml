// The small window of what plays (plasmoids/com.tlonix.playing) at every size
// of screen, with nobody playing.
//   qml playing.qml -- <folder for the pictures> [part/of]      (beside the widget's files)
// Whatever does not fit is written out, and it ends with 1.
import QtQuick
import QtQuick.Layouts
import QtQuick.Window
import QtTest
import "fits.js" as Fits

Window {
    id: stand
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property string out: args[0]
    visible: true
    color: "#1b2433"
    flags: Qt.FramelessWindowHint
    Brand { id: brand }

    // ── what the widget and Plasma hand it ──
    ListModel { id: one; property int currentIndex: 0 }
    ListModel { id: several; property int currentIndex: 1 }
    property QtObject bar: QtObject {
        property QtObject player: QtObject {
            property real length: 5025000000
            property real position: 2000000000
            property string artUrl: ""
            property bool canSeek: true
            property bool canGoNext: true
            property bool canGoPrevious: false
            function updatePosition() {}
        }
        property rect room
        property bool expanded: true
        property bool playing: true
        property bool canOpen: true
        property string title: "Songs for the hour before the hour before the Moon comes up, the second part"
        property string by: "An orchestra with a name that is longer than its longest piece"
        property string who: "Klangy"
        function called(identity, entry, pid) { return identity; }
        function toggle() {}
        property int nexts: 0
        function next() { nexts += 1; }
        function back() {}
        function open() {}
    }

    // ── the rounds ──
    readonly property var screens: [
        [1024, 600], [1024, 768], [1280, 800], [1366, 768], [1536, 864], [1920, 1080],
        [2560, 1440], [3440, 1440], [1080, 1920], [720, 1280], [800, 600], [800, 480], [540, 960]
    ]
    property var rounds: {
        const some = [];
        for (const size of screens) for (const what of ["one", "several"]) some.push({ w: size[0], h: size[1], what: what });
        const part = String(args[1] || "1/1").split("/").map(Number);
        return some.filter((round, i) => i % part[1] === part[0] - 1);
    }
    property int at: -1
    property int wrong: 0
    property var now: ({})

    // (Asked of the ground, not of the window itself: what is scrolled out of the window is not a fault.)
    Item {
        id: ground
        anchors.fill: parent
        Rectangle { anchors.fill: place; color: brand.glass; radius: brand.radius }
        Loader { id: place; x: 8; y: 8 }
    }
    function next() {
        at += 1;
        if (at >= rounds.length) { console.info("playing: " + rounds.length + " rounds, " + wrong + " faults"); Qt.exit(wrong ? 1 : 0); return; }
        now = rounds[at];
        width = now.w; height = now.h;
        bar.room = Qt.rect(0, 0, now.w, now.h - brand.px(48));
        place.source = "";
        place.setSource("Player.qml", { bar: bar, programs: now.what === "one" ? one : several });
        const panel = place.item;
        if (!panel) { console.warn("the player did not load"); Qt.exit(2); return; }
        panel.width = Qt.binding(() => panel.Layout.preferredWidth);
        panel.height = Qt.binding(() => panel.Layout.preferredHeight);
        settle.restart();
    }
    // Right and Left on the time line go five seconds on and back, and not to the next piece.
    TestCase { id: hand; when: false }
    function find(from, what) {
        for (const child of from.children) { const it = what(child) ? child : find(child, what); if (it) return it; }
        return null;
    }
    function press(panel, said) {
        const line = find(panel, i => i.held !== undefined && i.part !== undefined), was = bar.player.position;
        if (!line || !line.activeFocusOnTab) { said.push("the time line is not reached with Tab"); return; }
        line.forceActiveFocus();
        hand.keyClick(Qt.Key_Right);
        if (bar.player.position !== was + 5000000) said.push("Right on the time line went " + (bar.player.position - was) / 1000000 + " seconds");
        hand.keyClick(Qt.Key_Left);
        if (bar.player.position !== was) said.push("Left on the time line does not go back");
        if (bar.nexts) said.push("Right on the time line went to the next piece");
        panel.forceActiveFocus();
        hand.keyClick(Qt.Key_Right);
        if (bar.nexts !== 1) said.push("Right on the player does not go to the next piece");
        bar.nexts = 0;
    }
    Timer {
        id: settle
        interval: 300
        onTriggered: {
            const panel = place.item, name = now.w + "x" + now.h + "-" + now.what;
            const said = Fits.faults(ground, { finger: 44 });
            if (panel.width > bar.room.width - 16 || panel.height > bar.room.height - 16) said.push("it reaches over the bar: " + panel.width + "x" + panel.height);
            if (at === 0) press(panel, said);
            const done = () => {
                said.forEach(s => console.warn("FAULT " + name + ": " + s));
                wrong += said.length;
                next();
            };
            if (said.length || /^(1024x600|1920x1080|800x480)-/.test(name)) ground.grabToImage(r => { r.saveToFile(out + "/playing-" + name + ".png"); done(); });
            else done();
        }
    }
    Component.onCompleted: {
        for (const name of ["", "Klangy", "A browser with a long name", "Films"]) several.append({ identity: name, desktopEntry: "", isMultiplexer: name === "" });
        next();
    }
}
