// Draws a World made on this computer with the wallpaper's own sky, four times
// over (dusk, noon, night, snow; one made of a day: four moments of its motion
// in its own hour), and measures it beside a World of ours. It
// runs in a box without the graphics card (server/maker.mjs), so a World that
// is far too much for it is found out here and not on the person's screen.
// Then once more as it is lived with: large, on a tall screen, at night, and
// at night some seconds later (look.png). A sketch (`show` in its manifest: the
// hour that suits it) is drawn once and not measured.
//
//   qml draw.qml -- <Sky.qml> <manifest as JSON> <folder for the pictures>
import QtQuick
import QtQuick.Window

Window {
    id: win
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property var made: JSON.parse(args[1])
    readonly property var hour: made.day ? [made.day.at, made.day.weather] : null
    readonly property var hours: ({ dusk: ["2026-10-10T17:05:00Z", "clear"], noon: ["2026-06-10T11:00:00Z", "clouds"], night: ["2026-10-10T22:30:00Z", "clear"], snow: ["2026-01-10T15:20:00Z", "snow"] })
    // name, when, weather, clock, wide, high
    readonly property var shots: {
        const small = [480, 300], at = n => hour || hours[n];
        if (made.show) return [["sketch"].concat(hours[made.show] || hours.dusk, 37, 640, 400)];
        const four = ["dusk", "noon", "night", "snow"].map((n, i) => [n].concat(at(n), hour ? [37, 640, 1500, 2600][i] : 37, small));
        return four.concat([["large"].concat(at("dusk"), 37, 800, 500), ["tall"].concat(at("dusk"), 37, 392, 760), ["dark"].concat(at("night"), 37, 396, 248), ["later"].concat(at("night"), 45, 396, 248)]);
    }
    property int step: -1
    property int seen: 0
    property real from: 0
    property var times: []
    property var cost: ({})
    readonly property var sky: loader.item
    width: 1200; height: 760
    visible: true
    function say(o) { console.info("DRAWN " + JSON.stringify(o)); }

    Loader { id: loader; width: 480; height: 300 }
    Component.onCompleted: {
        loader.setSource("file://" + args[0], { at: new Date("2026-10-10T17:05:00Z"), forceWeather: "clear", lat: 47, lon: 8, weather: false, animate: false, clock: 37, own: JSON.stringify([made]), world: "babel", quality: 1, emblemOn: false });
        if (loader.status === Loader.Error) { say({ error: "the sky did not load" }); Qt.exit(1); }
    }

    // First the one we know, then the new one: the same size, the same moment
    // (one made of a day too: else the same World would weigh more at night).
    Timer { id: settle; interval: 250; running: true; onTriggered: win.made.show ? win.sketch() : win.measure() }
    function sketch() { sky.world = made.id; sky.entry = sky.byId(made.id); next(); }
    function measure() { times = []; seen = sky.drawn; from = Date.now(); sky.redraw(); poll.start(); }
    Timer {
        id: poll
        interval: 1; repeat: true
        onTriggered: {
            if (win.sky.drawn === win.seen) return;
            win.times.push(Date.now() - win.from);
            if (win.times.length < 13) { win.seen = win.sky.drawn; win.from = Date.now(); win.sky.redraw(); return; }
            stop();
            // The first still carries the compiling. The quickest few count: what else the computer does can only add to a frame.
            win.cost[win.sky.entry.id] = win.times.slice(1).sort((a, b) => a - b)[2];
            if (win.sky.entry.id !== win.made.id) { win.sky.world = win.made.id; win.sky.entry = win.sky.byId(win.made.id); again.start(); return; }
            win.say({ cost: win.cost[win.made.id], known: win.cost.babel });
            win.next();
        }
    }
    Timer { id: again; interval: 400; onTriggered: win.measure() }

    function next() {
        step++;
        if (step >= shots.length) {
            if (made.show) { say({ done: true }); Qt.quit(); return; }
            sheet.visible = true; last.start(); return;
        }
        const [, at, weather, clock, w, h] = shots[step];
        loader.width = w; loader.height = h;
        sky.at = new Date(at); sky.forceWeather = weather; sky.clock = clock;
        if (hour && made.day.lat !== undefined) { sky.lat = made.day.lat; sky.lon = made.day.lon; }
        seen = sky.drawn; sky.redraw(); grab.start();
    }
    Timer {
        id: grab
        interval: 500
        onTriggered: win.sky.grabToImage(r => { r.saveToFile(win.args[2] + "/" + win.shots[win.step][0] + ".png"); win.say({ picture: win.shots[win.step][0] }); win.next(); })
    }
    // The four of them, for whoever looks: one picture.
    Grid {
        id: sheet
        visible: false
        width: 960; height: 600
        columns: 2
        Repeater { model: sheet.visible ? win.shots.slice(0, 4) : []; Image { required property var modelData; width: 480; height: 300; cache: false; source: "file://" + win.args[2] + "/" + modelData[0] + ".png" } }
    }
    Item {
        id: look
        visible: sheet.visible
        width: 1200; height: 760
        Repeater {
            model: sheet.visible ? [["large", 0, 0], ["tall", 808, 0], ["dark", 0, 512], ["later", 404, 512]] : []
            Image { required property var modelData; x: modelData[1]; y: modelData[2]; cache: false; source: "file://" + win.args[2] + "/" + modelData[0] + ".png" }
        }
    }
    Timer {
        id: last
        interval: 400
        onTriggered: sheet.grabToImage(r => {
            r.saveToFile(win.args[2] + "/sheet.png");
            look.grabToImage(l => { l.saveToFile(win.args[2] + "/look.png"); win.say({ done: true }); Qt.quit(); }, Qt.size(1200, 760));
        }, Qt.size(960, 600))
    }
}
