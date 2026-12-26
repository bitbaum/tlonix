import QtQuick
import org.kde.bluezqt as BluezQt

Item {
    readonly property var all: BluezQt.Manager.adapters
    readonly property bool there: all.length > 0
    readonly property bool on: BluezQt.Manager.bluetoothOperational
    readonly property string name: { const near = BluezQt.Manager.connectedDevices; return near.length ? near[0].name : ""; }
    function set(yes) {
        BluezQt.Manager.bluetoothBlocked = !yes;
        for (const one of all) one.powered = yes;
    }
}
