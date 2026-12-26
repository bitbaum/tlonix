// Draws a World made on this computer with the wallpaper's own sky, four times
// over (dusk, noon, night, snow; one made of a day: four moments of its motion
// in its own hour), and measures it beside a World of ours. It
// runs in a box without the graphics card (server/maker.mjs), so a World that
// is far too much for it is found out here and not on the person's screen.
//
//   qml draw.qml -- <Sky.qml> <manifest as JSON> <folder for the pictures>
import QtQuick
import QtQuick.Window

Window {
    id: win
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property var made: JSON.parse(args[1])
    readonly property var hour: made.day ? [made.day.at, made.day.weather] : null
    readonly property var clocks: hour ? [37, 640, 1500, 2600] : [37, 37, 37, 37]
    readonly property var moments: hour ? ["dusk", "noon", "night", "snow"].map(n => [n].concat(hour)) : [["dusk", "2026-10-10T17:05:00Z", "clear"], ["noon", "2026-06-10T11:00:00Z", "clouds"], ["night", "2026-10-10T22:30:00Z", "clear"], ["snow", "2026-01-10T15:20:00Z", "snow"]]
    property int step: -1
    property int seen: 0
    property real from: 0
    property var times: []
    property var cost: ({})
    readonly property var sky: loader.item
    width: 480; height: 300
    visible: true
    function say(o) { console.info("DRAWN " + JSON.stringify(o)); }

    Loader { id: loader; anchors.fill: parent }
    Component.onCompleted: {
        loader.setSource("file://" + args[0], { at: new Date("2026-10-10T17:05:00Z"), forceWeather: "clear", lat: 47, lon: 8, weather: false, animate: false, clock: 37, own: JSON.stringify([made]), world: "babel", quality: 1, emblemOn: false });
        if (loader.status === Loader.Error) { say({ error: "the sky did not load" }); Qt.exit(1); }
    }

    // First the one we know, then the new one: the same size, the same moment
    // (one made of a day too: else the same World would weigh more at night).
    Timer { id: settle; interval: 250; running: true; onTriggered: win.measure() }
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
        if (step >= moments.length) { sheet.visible = true; last.start(); return; }
        sky.at = new Date(moments[step][1]); sky.forceWeather = moments[step][2]; sky.clock = clocks[step];
        if (hour && made.day.lat !== undefined) { sky.lat = made.day.lat; sky.lon = made.day.lon; }
        seen = sky.drawn; sky.redraw(); grab.start();
    }
    Timer {
        id: grab
        interval: 500
        onTriggered: win.sky.grabToImage(r => { r.saveToFile(win.args[2] + "/" + win.moments[win.step][0] + ".png"); win.say({ picture: win.moments[win.step][0] }); win.next(); })
    }
    // The four of them, for whoever looks: one picture.
    Grid {
        id: sheet
        visible: false
        width: 960; height: 600
        columns: 2
        Repeater { model: sheet.visible ? win.moments : []; Image { required property var modelData; width: 480; height: 300; cache: false; source: "file://" + win.args[2] + "/" + modelData[0] + ".png" } }
    }
    Timer {
        id: last
        interval: 400
        onTriggered: sheet.grabToImage(r => { r.saveToFile(win.args[2] + "/sheet.png"); win.say({ done: true }); Qt.quit(); }, Qt.size(960, 600))
    }
}
