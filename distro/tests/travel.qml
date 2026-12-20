// The way to another World, watched: the wallpaper in a window, a wish for
// another World (or the pointer laid on the emblem), and pictures of what is
// shown from then on.
//
//   qml travel.qml -- out=<folder> name=<prefix> from=<World> to=<World|next|-> look=<auto|full|calm|still>
//                     motion=<on|off> hold=<0..1> hover=<seconds> w=<width> h=<height>
//
// to=-      no wish: only the pointer rests on the emblem for `hover` seconds,
//           and <name>.png is what that looks like.
// hold=x    the rings stop at that point of the way and <name>.png is taken
//           there, full size.
// otherwise the journey runs by the clock: <name>-000.png is taken before the
//           wish, a small picture every 100 ms from then on (<name>-001.png,
//           ...), and <name>-there.png, full size, once it has arrived. A line
//           "TRAVEL <ms> <phase>" is written at every step of the way.
//
// It tells the wallpaper that there is a graphics card (there is none where
// the checks run), so that the look is not decided by its absence.
import QtQuick
import QtQuick.Window
import "contents/ui" as Plugin

Window {
    id: win
    readonly property var a: {
        const o = { out: ".", name: "travel", from: "lake", to: "next", look: "full", motion: "on", hold: -1, hover: 0, w: 960, h: 600 };
        for (const s of Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)) {
            const i = s.indexOf("=");
            if (i > 0) o[s.slice(0, i)] = s.slice(i + 1);
        }
        return o;
    }
    readonly property bool held: Number(a.hold) >= 0
    width: Number(a.w); height: Number(a.h)
    visible: true; color: "black"; flags: Qt.Window | Qt.FramelessWindowHint
    property int n: 0
    property real wished: 0

    Plugin.Sky {
        id: sky
        anchors.fill: parent
        // A winter night with the Moon up, as the previews have it; the clock still runs.
        at: new Date("2026-12-18T21:30:00Z")
        travels: true
        forceWeather: "clear"
        lat: 47.4; lon: 8.5; weather: false
        animate: win.a.motion !== "off"
        world: win.a.from
        look: win.a.look
        graphicsCard: true
        ringHold: Number(win.a.hold)
        onPhaseChanged: {
            if (win.wished) console.info("TRAVEL " + (Date.now() - win.wished) + " " + (phase || "there") + (how && phase ? " (" + how + ")" : ""));
            // Held on the way: the picture is taken a moment later, when the World behind the rings has been drawn again.
            if (win.wished && phase === "rings" && win.held) heldShot.start();
            if (win.wished && phase === "") arrived.start();
        }
    }
    function small(name) { sky.grabToImage(function (r) { r.saveToFile(win.a.out + "/" + name + ".png"); }, Qt.size(240, Math.round(240 * height / width))); }
    function full(name, then) { sky.grabToImage(function (r) { r.saveToFile(win.a.out + "/" + name + ".png"); if (then) then(); }); }

    // The first World needs a moment in software: wait until it is drawn (twice where it moves), then two seconds more.
    Timer { interval: 200; running: true; repeat: true; onTriggered: if (sky.drawn >= (sky.moving && sky.lookNow === "full" ? 2 : 1) || !sky.entry) { stop(); begin.start(); } }
    Timer {
        id: begin
        interval: 2000
        onTriggered: {
            if (win.a.to === "-") { sky.hovered = true; hovering.start(); return; }
            if (!win.held) win.small(win.a.name + "-000");
            wish.start();
        }
    }
    Timer { id: hovering; interval: Number(win.a.hover) * 1000; onTriggered: win.full(win.a.name, Qt.quit) }
    Timer {
        id: wish
        interval: 400
        onTriggered: {
            win.wished = Date.now();
            console.info("TRAVEL 0 wish");
            sky.world = win.a.to === "next" ? sky.next() : win.a.to;
            if (!win.held) frames.start();
        }
    }
    Timer {
        id: frames
        interval: 100; repeat: true
        onTriggered: { win.n += 1; win.small(win.a.name + "-" + ("00" + win.n).slice(-3)); }
    }
    Timer { id: heldShot; interval: 1500; onTriggered: win.full(win.a.name, Qt.quit) }
    Timer { id: arrived; interval: 600; onTriggered: { frames.stop(); win.full(win.a.name + "-there", Qt.quit); } }
}
