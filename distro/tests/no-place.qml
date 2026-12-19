// What the wallpaper shows when no place is known, as a picture:
//   qml no-place.qml -- <out.png>
import QtQuick
import QtQuick.Window
import "contents/ui"

Window {
    id: win
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    width: 1280; height: 800
    visible: true
    NoPlace { id: none; anchors.fill: parent; zone: "UTC" }
    Timer {
        interval: 1000; running: true
        onTriggered: none.grabToImage(function (r) { r.saveToFile(win.args[0]); Qt.quit(); })
    }
}
