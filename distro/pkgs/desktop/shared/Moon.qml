// The Moon as a measure: new at 0, half at a half, full at 1.
import QtQuick
import QtQuick.Shapes

Item {
    id: moon
    property real lit: 0
    property color light: brand.accent
    Brand { id: brand }
    implicitWidth: 18
    implicitHeight: 18
    readonly property real r: Math.min(width, height) / 2
    readonly property real part: Math.max(0, Math.min(1, lit))

    Rectangle {
        anchors.fill: parent
        radius: width / 2
        color: "#1b1b21"
        border.width: 1
        border.color: brand.lineStrong
    }
    Shape {
        anchors.fill: parent
        visible: moon.part > 0.01
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeWidth: -1
            fillColor: moon.light
            startX: moon.r; startY: 0
            // The lit limb, down the right side; then back up along the
            // shadow's edge, which is half an ellipse.
            PathArc {
                x: moon.r; y: moon.r * 2
                radiusX: moon.r; radiusY: moon.r
                direction: PathArc.Clockwise
            }
            PathArc {
                x: moon.r; y: 0
                radiusX: Math.max(0.01, Math.abs(1 - 2 * moon.part) * moon.r); radiusY: moon.r
                direction: moon.part < 0.5 ? PathArc.Counterclockwise : PathArc.Clockwise
            }
        }
    }
}
