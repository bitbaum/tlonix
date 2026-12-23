// Tlonix's colours and faces for everything drawn in QML (the locked screen,
// the login, the launcher, the notices, the on-screen displays). The values are the website's (site/style.css); guide/test
// compares them, so the three cannot drift apart.
import QtQuick

QtObject {
    readonly property color ground: "#040405"
    readonly property color surface: "#0b0b0e"
    readonly property color ink: "#ededf0"
    readonly property color inkSoft: "#a4a4ae"
    readonly property color inkFaint: "#7c7c88"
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
}
