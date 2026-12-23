// The emblem keeps out of the way of icons, and is a door wherever it is drawn:
//   qml emblem.qml
// Two desktops, and icons put on the first as rectangles: the second keeps its
// emblem in the same place, though it has no icons. After each step it says
// where the emblem went; "emblem: ok" at the end, or what was wrong.
import QtQuick
import QtQuick.Window
import "contents/ui" as Plugin

Window {
    id: win
    width: 1920; height: 1080
    visible: true
    property var icons: []
    property var wrong: []
    property int step: -1
    readonly property var steps: [
        { name: "an empty desktop", icons: [] },
        // The desktop this went wrong on: a row of icons that ends just above the emblem's place. It rested clear
        // of them and wandered into them, and there it was drawn but could not be clicked.
        { name: "icons just beside its place", beside: true },
        { name: "icons over the whole upper half", icons: [Qt.rect(0, 0, 1920, 540)] },
        { name: "icons everywhere", icons: [Qt.rect(0, 0, 1920, 1080)], nowhere: true },
        { name: "the icons are gone again", icons: [], first: true }
    ]
    function meets(r, x, y, w, h) { return x < r.x + r.width && x + w > r.x && y < r.y + r.height && y + h > r.y; }
    Plugin.Sky {
        id: sky
        anchors.fill: parent
        lat: 51.5; lon: 0.0; weather: false; animate: false; world: "none"; graphicsCard: false
        covered: (x, y, w, h) => win.icons.some(r => win.meets(r, x, y, w, h))
    }
    Plugin.Sky {
        id: other
        anchors.fill: parent
        opacity: 0
        lat: 51.5; lon: 0.0; weather: false; animate: false; world: "none"; graphicsCard: false
    }
    function look() {
        const s = steps[step], d = sky.door, say = t => wrong = wrong.concat(s.name + ": " + t);
        console.info("emblem: " + s.name + ": place " + sky.spot + ", door " + Math.round(d.x) + "," + Math.round(d.y) + " " + Math.round(d.width) + " wide");
        if (s.nowhere ? other.spot < 0 : other.spot !== sky.spot) say("the other desktop has it in place " + other.spot);
        if (s.nowhere) { if (sky.spot !== -1 || d.width > 0) say("there is no room, and it is still there"); return; }
        if (sky.spot < 0) return say("it is not drawn, though there is room");
        if (!(d.width > 0)) return say("it is drawn, and is no door");
        if (s.beside && sky.spot === firstSpot) say("it stays where it wanders into them");
        if (icons.some(r => meets(r, d.x, d.y, d.width, d.height))) say("it stands in an icon");
        if (s.first && sky.spot !== firstSpot) say("it did not come back to its first place");
    }
    property int firstSpot: 0
    Timer {
        interval: 3000; running: true; repeat: true
        onTriggered: {
            if (win.step >= 0) win.look();
            if (win.step === 0) win.firstSpot = sky.spot;
            if (++win.step >= win.steps.length) {
                console.info(win.wrong.length ? "emblem: WRONG: " + win.wrong.join("; ") : "emblem: ok");
                return Qt.quit();
            }
            const s = win.steps[win.step], p = sky.placesOf(sky.comp)[Math.max(0, win.firstSpot)];
            // (beside: one pixel clear of the emblem at rest)
            win.icons = s.beside ? [Qt.rect(0, 0, 1920, p[1] * 1080 - 1)] : s.icons;
            sky.coveredTick++; other.coveredTick++; sky.coveredTick++;
        }
    }
}
