import QtQuick
import org.kde.plasma.networkmanagement as Network

Item {
    readonly property bool there: devices.wirelessDeviceAvailable && radio.wirelessHwEnabled
    readonly property bool on: radio.wirelessEnabled
    readonly property string name: String(status.wifiSSID || "")
    function set(yes) { handler.enableWireless(yes); }
    Network.AvailableDevices { id: devices }
    Network.EnabledConnections { id: radio }
    Network.WirelessStatus { id: status }
    Network.Handler { id: handler }
}
