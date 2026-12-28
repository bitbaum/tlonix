// Who passes by now and then, never on a schedule: a plane, a few birds, and
// where the World says so a cat or a fox. Rare, small, and unannounced. What
// they look like and how they move is passersby.js, the website's own drawing.
import QtQuick
import "passersby.js" as Passersby

Item {
    id: v
    property real sunElev: 0
    property bool calm: true          // no rain, snow, fog
    property bool animate: true
    property string force: ""         // previews: "plane", "birds", "cat" or "fox"
    property var list                 // who may come here (the World's manifest)
    property real fov: 0.42
    property real horizon: 0.12
    readonly property var view: ({ w: width, h: height, fov: fov, horizon: horizon })
    readonly property var light: ({ sunElev: sunElev, calm: calm })
    property var now: null            // the visit there is, if any
    property real t: 0                // seconds into it

    function come(who) {
        if (!who || width < 1 || height < 1) return;
        t = 0; now = Passersby.visit(who, view, Math.random); crossing.restart();
    }
    // Next visit 6..28 minutes away, chosen at random each time.
    Timer {
        running: v.animate && !v.force && !v.now
        interval: (6 + Math.random() * 22) * 60000
        onTriggered: { interval = (6 + Math.random() * 22) * 60000; v.come(Passersby.whoComes(v.list, v.light, Math.random)); }
    }
    NumberAnimation {
        id: crossing
        target: v; property: "t"; from: 0; to: v.now ? v.now.seconds : 1
        duration: (v.now ? v.now.seconds : 1) * 1000
        onFinished: v.now = null
    }
    // Another World, another size, or no movement: whoever was here is gone.
    function gone() { crossing.stop(); now = null; if (force) meet.restart(); }
    onListChanged: gone()
    onWidthChanged: gone()
    onHeightChanged: gone()
    onAnimateChanged: if (!animate && !force) gone()
    // A preview shows one visitor, standing still in the middle of its way.
    Timer {
        id: meet
        interval: 50; running: v.force !== ""
        onTriggered: {
            const who = (v.list || []).concat(Passersby.ANYWHERE).find(x => x.kind === v.force);
            if (!who || v.width < 1) return;
            v.now = Passersby.visit(who, v.view, () => 0.6); v.t = v.now.seconds * 0.45;
        }
    }
    onTChanged: paper.requestPaint()
    onNowChanged: paper.requestPaint()

    Canvas {
        id: paper
        readonly property var at: v.now ? Passersby.placeOf(v.now, v.t, v.view) : ({ x: 0, y: 0 })
        visible: v.now !== null
        x: at.x; y: at.y
        width: v.now ? v.now.w : 1; height: v.now ? v.now.h : 1
        onPaint: { const c = getContext("2d"); if (v.now) Passersby.drawVisit(c, v.now, v.t, v.light); }
    }
}
