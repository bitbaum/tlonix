// Things that pass through the sky now and then, never on a schedule: a plane
// (strobe and red light by night, a silver glint and a fading contrail by day)
// and a small flock of birds by day and at dusk. Rare, small, and unannounced.
import QtQuick
import QtQuick.Shapes

Item {
    id: v
    property real sunElev: 0
    property bool calm: true          // no rain, snow, fog
    property bool animate: true
    property string force: ""         // previews: "plane" or "birds"

    // Next visit 6..28 minutes away, chosen at random each time.
    Timer {
        id: next
        running: v.animate && !v.force
        interval: (6 + Math.random() * 22) * 60000
        onTriggered: {
            interval = (6 + Math.random() * 22) * 60000;
            if (!v.calm) return;
            if (v.sunElev > -6 && Math.random() < 0.55) birds.fly(); else plane.fly();
        }
    }
    Component.onCompleted: if (force === "plane") plane.fly(0.45); else if (force === "birds") birds.fly(0.45)

    // ── the plane ───────────────────────────────────────────────────────
    Item {
        id: plane
        property real p: 0                    // 0..1 across
        property real y0: 0.12; property real dir: 1
        visible: p > 0 && p < 1
        readonly property bool dark: v.sunElev < -4
        readonly property real px: dir > 0 ? -0.05 + p * 1.1 : 1.05 - p * 1.1
        function fly(at) {
            y0 = 0.08 + Math.random() * 0.22; dir = Math.random() < 0.5 ? 1 : -1;
            pa.duration = (200 + Math.random() * 120) * 1000;
            if (at !== undefined) { p = at; return; }
            pa.restart();
        }
        NumberAnimation { id: pa; target: plane; property: "p"; from: 0; to: 1 }
        readonly property real x0: px * v.width
        readonly property real yy: (y0 + 0.03 * plane.p) * v.height
        // contrail by day: a long fading streak behind it
        Rectangle {
            visible: !plane.dark
            width: v.width * 0.16; height: 1.6
            x: plane.dir > 0 ? plane.x0 - width : plane.x0
            y: plane.yy - 0.5
            rotation: plane.dir * -1.5
            transformOrigin: plane.dir > 0 ? Item.Right : Item.Left
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: Qt.rgba(1, 1, 1, plane.dir > 0 ? 0 : 0.45) }
                GradientStop { position: 1; color: Qt.rgba(1, 1, 1, plane.dir > 0 ? 0.45 : 0) }
            }
        }
        Rectangle {          // body glint by day / steady red by night
            width: plane.dark ? 2.2 : 2.6; height: width; radius: width / 2
            x: plane.x0 - width / 2; y: plane.yy - height / 2
            color: plane.dark ? "#ff4a3d" : "#f4f1ea"
            opacity: plane.dark ? 0.85 : 0.8
        }
        Rectangle {          // white strobe, night only
            visible: plane.dark
            width: 3; height: 3; radius: 1.5
            x: plane.x0 + 4 * plane.dir; y: plane.yy - 1.5
            color: "white"
            SequentialAnimation on opacity {
                running: plane.visible && plane.dark && v.animate; loops: Animation.Infinite
                NumberAnimation { to: 1; duration: 60 }
                NumberAnimation { to: 0; duration: 140 }
                PauseAnimation { duration: 1100 }
            }
        }
    }

    // ── the birds ───────────────────────────────────────────────────────
    Item {
        id: birds
        property real p: 0
        property real y0: 0.3; property real dir: 1; property int n: 5
        visible: p > 0 && p < 1
        function fly(at) {
            y0 = 0.22 + Math.random() * 0.25; dir = Math.random() < 0.5 ? 1 : -1;
            n = 3 + Math.floor(Math.random() * 6);
            ba.duration = (55 + Math.random() * 40) * 1000;
            if (at !== undefined) { p = at; return; }
            ba.restart();
        }
        NumberAnimation { id: ba; target: birds; property: "p"; from: 0; to: 1 }
        Repeater {
            model: birds.n
            delegate: Shape {
                required property int index
                readonly property real s: Math.min(v.width, v.height) * (0.011 + 0.003 * ((index * 7) % 3))
                readonly property real off: index * 0.022
                width: s * 2; height: s
                x: ((birds.dir > 0 ? -0.08 + birds.p * 1.16 - off : 1.08 - birds.p * 1.16 + off)) * v.width
                y: (birds.y0 + (index % 2 ? 1 : -1) * index * 0.012
                    + 0.012 * Math.sin(birds.p * 9 + index)) * v.height
                // wings: a soft "m" whose tips rise and fall
                property real flap: 0
                SequentialAnimation on flap {
                    running: birds.visible && v.animate; loops: Animation.Infinite
                    NumberAnimation { from: 0; to: 1; duration: 260 + index * 23; easing.type: Easing.InOutSine }
                    NumberAnimation { from: 1; to: 0; duration: 300 + index * 19; easing.type: Easing.InOutSine }
                    PauseAnimation { duration: (index * 137) % 500 }
                }
                preferredRendererType: Shape.CurveRenderer
                ShapePath {
                    strokeColor: v.sunElev > 2 ? Qt.rgba(0.12, 0.13, 0.16, 0.55) : Qt.rgba(0.06, 0.06, 0.09, 0.7)
                    strokeWidth: 1.4; fillColor: "transparent"; capStyle: ShapePath.RoundCap
                    startX: 0; startY: s * (0.2 + 0.6 * flap)
                    PathQuad { x: s; y: s * 0.55; controlX: s * 0.5; controlY: s * (0.1 - 0.3 * flap) }
                    PathQuad { x: s * 2; y: s * (0.2 + 0.6 * flap); controlX: s * 1.5; controlY: s * (0.1 - 0.3 * flap) }
                }
            }
        }
    }
}
