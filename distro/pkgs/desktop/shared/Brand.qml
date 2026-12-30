// Tlonix's colours, faces and sizes for everything drawn in QML (the locked
// screen, the login, the launcher, the notices, the on-screen displays). The
// colours are the website's (site/style.css); guide/test compares them, so the
// three cannot drift apart.
import QtQuick
import org.kde.kirigami as Kirigami

QtObject {
    readonly property color ground: "#040405"
    readonly property color surface: "#0b0b0e"
    readonly property color ink: "#ededf0"
    readonly property color inkSoft: "#a4a4ae"
    readonly property color inkFaint: "#8b8b95"
    readonly property color accent: "#e8c07a"
    readonly property color warn: "#e8a07a"
    // Glass: what lies over the picture; its edge; a stronger edge; a touch of light under the pointer.
    readonly property color glass: "#f00b0b0e"
    readonly property color line: "#1fffffff"
    readonly property color lineStrong: "#33ffffff"
    readonly property color touch: "#12ffffff"
    readonly property int radius: 14
    readonly property string sans: "Inter"
    readonly property string serif: "Cormorant"

    // Every size in these files is written for letters of 10 points, which is
    // what Tlonix starts with, and asked of px(): somebody who reads larger
    // letters gets the words larger, and the boxes around them, at once.
    // (Kirigami's font, and not Qt.application's: that one never says that it
    // changed.)
    readonly property real points: Kirigami.Theme.defaultFont.pointSize
    readonly property real text: points > 0 ? Math.max(0.9, Math.min(2, points / 10)) : 1
    function px(size: real): int { return Math.round(size * text); }
    // The least a finger can hit, whatever the letters.
    readonly property int finger: 44
}
