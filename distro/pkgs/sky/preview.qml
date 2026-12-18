// Draw the sky for any moment, place and weather, without a desktop, and save
// it as a picture. Used by the build's own check (distro/tests) and for
// looking at a change before installing it. Run from a folder that holds this
// file next to the plugin's contents/:
//
//   qml preview.qml -- <out.png> <ISO time> <weather> <width> <height> <lat> <lon> [plane|birds]
//
// weather: clear, clouds, wind, mist, rain, snow. Nothing is fetched.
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
        forceVisitor: win.args[7] || ""
    }
    Timer {
        interval: 1500; running: true
        onTriggered: s.grabToImage(function (r) { r.saveToFile(win.args[0]); Qt.quit(); })
    }
}
