// The window Plasma shows when a key changed the volume, the light or the
// like. Plasma looks its own up by the name of a module
// (org.kde.plasma.workspace.osd); the Tlonix module puts this folder before
// Plasma's for plasmashell alone, so Plasma's file is neither changed nor
// covered on disk. Plasma sets these properties and `visible`, and hides it
// after `timeout`.
import QtQuick
import org.kde.plasma.core as PlasmaCore

PlasmaCore.Dialog {
    property alias timeout: level.timeout
    property alias osdValue: level.osdValue
    property alias osdMaxValue: level.osdMaxValue
    property alias osdAdditionalText: level.osdAdditionalText
    property alias icon: level.icon
    property alias showingProgress: level.showingProgress

    type: PlasmaCore.Dialog.OnScreenDisplay
    location: PlasmaCore.Types.Floating
    backgroundHints: PlasmaCore.Dialog.NoBackground
    flags: Qt.WindowDoesNotAcceptFocus
    outputOnly: true

    mainItem: Level {
        id: level
        width: implicitWidth
        height: implicitHeight
    }
}
