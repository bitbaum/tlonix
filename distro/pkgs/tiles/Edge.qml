// A thin line around the window that has the keyboard, in the desktop's accent
// (gold, unless somebody chose another), in the gap between the tiles, so it
// covers nothing. It takes no clicks, and it is not there for a window that
// fills the screen, or on top of nothing.
import QtQuick as Quick
import org.kde.kwin // has a Window of its own
import org.kde.kirigami as Kirigami

Quick.Window {
    id: edge
    readonly property var of: Workspace.activeWindow
    readonly property var at: of ? of.frameGeometry : Qt.rect(0, 0, 0, 0)
    readonly property bool fills: of !== null && (of.fullScreen || of.maximizeMode === 3)
    readonly property int away: 3

    flags: Qt.BypassWindowManagerHint | Qt.FramelessWindowHint | Qt.WindowTransparentForInput | Qt.WindowDoesNotAcceptFocus
    // KWin's name for a line drawn around something: effects leave it alone.
    property bool __kwin_outline: true
    transientParent: null // the script has no window of its own to belong to
    color: "transparent"
    visible: of !== null && of.normalWindow && of.managed && !of.minimized && !of.move && !fills && of.resourceClass !== "tlonix-guide"
    x: at.x - away
    y: at.y - away
    width: Math.max(1, at.width + 2 * away)
    height: Math.max(1, at.height + 2 * away)

    Quick.Rectangle {
        anchors.fill: parent
        color: "transparent"
        radius: 8
        border.width: 2
        border.color: Kirigami.Theme.highlightColor
        opacity: 0.85
    }
}
