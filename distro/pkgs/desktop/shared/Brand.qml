// Tlonix's colours and faces for the screens drawn in QML (the locked screen,
// the login). The values are the website's (site/style.css); guide/test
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
    readonly property string sans: "Inter"
    readonly property string serif: "Cormorant"
}
