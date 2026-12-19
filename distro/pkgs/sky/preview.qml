// Draw the sky for any moment, place and weather, without a desktop, and save
// it as a picture. Used by the build's own check (distro/tests) and for
// looking at a change before installing it. Run from a folder that holds this
// file next to the plugin's contents/:
//
//   qml preview.qml -- <out.png> <ISO time> <weather> <width> <height> <lat> <lon> [plane|birds|-] [world] [tier]
//
// weather: clear, clouds, wind, mist, rain, snow. Nothing is fetched.
// world: "today" (the World of that day, as on any desktop), a World's id, or
// "none" for the sky alone. tier: 0, 1 or 2 (2 when left out).
import QtQuick
import QtQuick.Window
import "contents/ui"

Window {
    id: win
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    width: Number(args[3] || 1440); height: Number(args[4] || 900)
    visible: true
    Sky {
        id: s
        anchors.fill: parent
        at: new Date(win.args[1])
        forceWeather: win.args[2] || "clouds"
        lat: Number(win.args[5] || 40)
        lon: Number(win.args[6] || 0)
        weather: false
        animate: false
        clock: 37
        forceVisitor: win.args[7] && win.args[7] !== "-" ? win.args[7] : ""
        world: win.args[8] || "today"
        quality: win.args[9] === undefined ? 2 : Number(win.args[9])
    }
    // In software a World's first frame can take seconds; the picture is
    // taken two whole frames after everything has been drawn once.
    property int frames: 0
    onFrameSwapped: { frames++; if (frames < 3) update(); else if (frames === 3) grab.start(); }
    Timer {
        id: grab
        interval: 300
        onTriggered: s.grabToImage(function (r) {
            console.info("Tlonix Sky preview: " + (s.entry ? s.entry.id : "no World") + (s.moleculesInView.length ? ", with " + s.moleculesInView.join(" and ") : ""));
            r.saveToFile(win.args[0]); Qt.quit();
        })
    }
}
