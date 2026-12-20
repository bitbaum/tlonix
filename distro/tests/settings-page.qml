// Load the wallpaper's settings page outside Plasma and save a picture of it:
//   qml settings-page.qml -- <out.png>
import QtQuick
import QtQuick.Window
import org.kde.kirigami as Kirigami

Window {
    id: win
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    width: 760; height: 980
    visible: true
    color: "#202124"
    // Plasma's dialog has a layout of this name; the page lines up with it.
    Kirigami.FormLayout { id: parentLayout }
    Loader {
        id: page
        anchors { fill: parent; margins: 24 }
        source: "contents/ui/config.qml"
        onStatusChanged: if (status === Loader.Error) { console.error("settings page failed to load"); Qt.exit(1); }
        onLoaded: {
            item.cfg_AutoLocation = false;
            item.cfg_Latitude = 38.7;
            item.cfg_Longitude = -9.1;
            item.cfg_Weather = true;
            item.cfg_World = "lake";
            item.cfg_Quality = -1;
            item.cfg_Look = "auto";
            item.cfg_Emblem = true;
        }
    }
    Timer {
        interval: 1500; running: true
        onTriggered: page.grabToImage(function (r) { r.saveToFile(win.args[0]); Qt.quit(); })
    }
}
