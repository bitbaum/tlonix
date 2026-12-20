// Several desktops in one engine, as in a Plasma shell with several screens:
// a window with the wallpaper for each, all started at once, watched for a
// while. What the wallpaper decides it writes itself ("Tlonix Sky: ...");
// this adds a line every five seconds and, at the end, how many desktops were
// ever measuring at the same moment (it has to be one) and how each ended.
//   qml desks.qml -- <World> <weather|-> <seconds> <desktops> <width> <height> [busy seconds] [card|none]
// It ends after <seconds>, or sooner once every desktop has its verdict (the
// look Calm, because the World came too slowly twice; or Still, for want of a
// graphics card).
// "busy seconds" keeps the graphics card and the main thread occupied for
// that long, as a starting shell does. "card" and "none" tell the wallpaper
// that there is a graphics card, or none, instead of letting it look.
import QtQuick
import QtQuick.Window
import QtQml.Models
import "contents/ui" as Plugin

QtObject {
    id: top
    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    readonly property real busy: Number(args[6] || 0)
    property int secs: 0
    property int atOnce: 0
    property real spin: 0
    property var wins: []
    property var desktops: Instantiator {
        model: Number(top.args[3] || 3)
        delegate: Window {
            id: win
            required property int index
            // Bindings here run before `top.args` is set: read the arguments again.
            readonly property var a: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
            width: Number(a[4] || 1280); height: Number(a[5] || 720)
            color: "black"; flags: Qt.Window | Qt.FramelessWindowHint
            property int frames: 0
            property bool measured: false
            property alias sky: s
            Plugin.Sky {
                id: s
                anchors.fill: parent
                lat: 47.4; lon: 8.5; weather: false; animate: true
                world: win.a[0]; forceWeather: win.a[1] === "-" ? "" : win.a[1]
                graphicsCard: win.a[7] === "card" ? true : win.a[7] === "none" ? false : null
                onProbingChanged: if (probing) win.measured = true
            }
            Repeater {
                model: top.busy > 0 && top.secs < top.busy ? 6 : 0
                ShaderEffectSource {
                    width: 4; height: 4; live: true; textureSize: Qt.size(3000, 2000)
                    sourceItem: Rectangle { width: 3000; height: 2000; rotation: top.spin; gradient: Gradient { GradientStop { position: 0; color: "white" } GradientStop { position: 1; color: "black" } } }
                }
            }
            onFrameSwapped: frames += 1
            Component.onCompleted: { top.wins.push(win); win.show(); }
        }
    }
    property var busyClock: Timer {
        interval: 16; repeat: true; running: top.busy > 0 && top.secs < top.busy
        onTriggered: { top.spin += 1; const t = Date.now(); while (Date.now() - t < 120) { } }
    }
    property var watch: Timer {
        interval: 100; running: true; repeat: true
        onTriggered: { let n = 0; for (const w of top.wins) if (w.sky.probing) n += 1; if (n > top.atOnce) top.atOnce = n; }
    }
    function state(w) { return "tier " + w.sky.tier + ", " + w.sky.fps + " asked, look " + w.sky.lookNow + (w.sky.cardless ? ", NO GRAPHICS CARD" : w.sky.held ? ", CALM BY VERDICT" : w.sky.resting ? ", resting" : "") + (w.sky.probing ? ", measuring" : ""); }
    property var clock: Timer {
        interval: 5000; running: true; repeat: true
        onTriggered: {
            top.secs += 5;
            let line = "DESKS " + top.secs + " s";
            for (const w of top.wins) { line += " | " + top.state(w) + ", " + (w.frames / 5).toFixed(0) + " frames a second"; w.frames = 0; }
            console.info(line);
            let allHeld = true;
            for (const w of top.wins) if (!w.sky.held && !(w.sky.cardless && top.secs >= 10)) allHeld = false;
            if (top.secs < Number(top.args[2] || 60) && !allHeld) return;
            console.info("DESKS measuring at once, at most: " + top.atOnce);
            for (const w of top.wins) console.info("DESKS end: " + (w.measured ? "measured" : "never measured") + ", " + top.state(w));
            Qt.quit();
        }
    }
}
