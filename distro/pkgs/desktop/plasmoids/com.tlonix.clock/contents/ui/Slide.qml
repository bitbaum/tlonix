// How much of something: a line with a point on it to pull. The arrows move it as well.
import QtQuick

Item {
    id: slide
    property string says: ""
    property real at: 0
    property bool off: false
    signal pulled(real part)
    Brand { id: brand }
    // While it is pulled it is where the hand is; what it moves may take a moment to follow.
    property real hand: -1
    readonly property real part: Math.max(0, Math.min(1, hand >= 0 ? hand : at))
    height: brand.px(28)
    activeFocusOnTab: true
    Accessible.role: Accessible.Slider
    Accessible.name: says + ", " + Math.round(at * 100)
    Accessible.onIncreaseAction: step(0.05)
    Accessible.onDecreaseAction: step(-0.05)
    function step(by) { pulled(Math.max(0, Math.min(1, at + by))); }
    Keys.onLeftPressed: step(-0.05)
    Keys.onRightPressed: step(0.05)
    Rectangle { id: line; anchors.verticalCenter: parent.verticalCenter; width: parent.width; height: 2; radius: 1; color: brand.lineStrong }
    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: point.x + point.width / 2; height: 2; radius: 1; color: point.color }
    Rectangle {
        id: point
        anchors.verticalCenter: parent.verticalCenter
        width: brand.px(slide.activeFocus || area.containsMouse ? 14 : 12)
        height: width
        radius: width / 2
        x: (slide.width - width) * slide.part
        color: slide.off ? brand.inkFaint : brand.accent
    }
    MouseArea {
        id: area
        anchors.centerIn: parent
        width: parent.width + brand.px(12)
        height: Math.max(parent.height, brand.finger)
        hoverEnabled: true
        preventStealing: true
        cursorShape: Qt.PointingHandCursor
        function pull(x) { slide.hand = Math.max(0, Math.min(1, (x - (width - slide.width) / 2 - point.width / 2) / (slide.width - point.width))); slide.pulled(slide.hand); }
        onPressed: mouse => pull(mouse.x)
        onPositionChanged: mouse => { if (pressed) pull(mouse.x); }
        onReleased: rest.restart()
        onCanceled: slide.hand = -1
        onWheel: wheel => { slide.step(wheel.angleDelta.y > 0 ? 0.05 : -0.05); }
    }
    Timer { id: rest; interval: 400; onTriggered: slide.hand = -1 }
}
