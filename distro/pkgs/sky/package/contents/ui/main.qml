// Plasma wrapper for Tlonix Sky. Holds still when animations are turned off in
// System Settings (Kirigami's durations drop to 0), as reduced motion asks.
//
// It is also where a wish for another World is heard and kept. However it was
// made (a click on the emblem, the desktop's menu, the key, a word to Virgil,
// `tlonix-sky world next`), it ends as this desktop's own setting "World", and
// the Sky travels to whatever that setting names.
import QtQuick
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore
import org.kde.kirigami as Kirigami
import "desks.js" as Desks

WallpaperItem {
    id: root

    Place { id: place }
    readonly property bool auto: root.configuration.AutoLocation
    // A place given in the settings always counts; one taken from the time
    // zone only if that zone names a city.
    readonly property bool placed: !auto || place.known
    function tenth(v) { return Math.round(v * 10) / 10; }

    // ── another World ───────────────────────────────────────────────────
    // "The next one" is a wish, not a place. Made on a desktop (the emblem,
    // the menu) it reaches every desktop of this shell through desks.js; made
    // outside (the key, tlonix-sky) it arrives as a change of the setting
    // "Wish". Either way it is answered by writing the World after the one
    // shown, and that is what stays written.
    readonly property string world: String(root.configuration.World).trim()
    readonly property string wish: root.configuration.Wish
    property bool up: false
    Component.onCompleted: up = true
    // (Later: not inside the script that is writing the wish.)
    onWishChanged: if (up && wish) Qt.callLater(go, "next")
    readonly property string desk: sky.desk
    onDeskChanged: if (desk) Desks.listen(desk, go)
    function go(where) {
        const to = where === "next" ? sky.next() : where;
        if (to === world) return;
        // Written twice, the first time with a space after it (which is not
        // read). Plasma saves a setting only if it differs from what Plasma
        // itself last read or saved, and a script (Virgil, tlonix-sky) may
        // have written another World since without that being noticed: the
        // World wished for now could then stay unsaved, and the desktop come
        // back from a restart somewhere else.
        root.configuration.World = to + " "; root.configuration.writeConfig();
        root.configuration.World = to; root.configuration.writeConfig();
    }
    // Lazily launch a Tlonix desktop command (Virgil, Listening Room) without
    // adding a hard module dependency where Plasma 5 support is absent.
    property QtObject runner: null
    function launch(cmd) {
        try {
            if (!runner) {
                runner = Qt.createQmlObject(
                    'import org.kde.plasma.plasma5support as P5\nP5.DataSource { engine: "executable"; onNewData: function (src) { disconnectSource(src); } }',
                    root,
                    "TlonixRunner"
                );
            }
            runner.connectSource(cmd);
        } catch (e) {
            console.info("Tlonix Sky: could not launch " + cmd + ": " + e);
        }
    }
    // In the menu of the desktop (right click), on every desktop at once.
    contextualActions: [
        PlasmaCore.Action {
            text: "Another World"
            icon.name: "preferences-desktop-wallpaper"
            visible: root.placed
            onTriggered: Desks.wish("next")
        },
        PlasmaCore.Action {
            text: "Today\u2019s World"
            icon.name: "view-calendar-day"
            visible: root.placed && root.world !== "today" && root.world !== "auto"
            onTriggered: Desks.wish("today")
        },
        PlasmaCore.Action {
            text: "Open Virgil"
            icon.name: "tlonix-virgil"
            onTriggered: root.launch("tlonix-guide open")
        },
        PlasmaCore.Action {
            text: "Open Listening Room"
            icon.name: "tlonix-music"
            onTriggered: root.launch("tlonix-music")
        }
    ]

    Sky {
        id: sky
        anchors.fill: parent
        visible: root.placed
        animate: Kirigami.Units.longDuration > 1
        lat: root.auto ? place.latitude : root.tenth(Math.max(-90, Math.min(90, root.configuration.Latitude)))
        lon: root.auto ? place.longitude : root.tenth(Math.max(-180, Math.min(180, root.configuration.Longitude)))
        weather: root.configuration.Weather && root.placed
        world: root.world
        quality: root.configuration.Quality
        look: root.configuration.Look
        emblemOn: root.configuration.Emblem
        hovered: door.hovered
        covered: (x, y, s) => door.covers(x, y, s)
    }
    // The wallpaper lies under everything the desktop holds (its icons take
    // the pointer first), so the emblem could never feel the pointer. This
    // small, empty thing can: it is as big as the emblem, lies over it, and is
    // handed to the desktop itself to keep on top. What is under it does not
    // get the pointer or a left click there, so it steps aside where the
    // desktop has put something of its own: an icon, a widget. (Then the
    // emblem is only a picture; the key, the menu and Virgil remain.)
    Item {
        id: door
        parent: root.parent
        z: 999
        x: sky.door.x; y: sky.door.y; width: sky.door.width; height: sky.door.height
        visible: root.placed && width > 0 && !taken
        property bool taken: false
        onTakenChanged: console.info("Tlonix Sky: the door " + (taken ? "is under something of the desktop's, so it is only a picture" : "opens again"))
        // Is something of the desktop's at this point? Asked of Plasma's own desktop (its Folder View and its
        // widgets); a desktop that is built otherwise is taken to be empty here.
        function holds(x, y) {
            const desktop = root.parent;
            // Widgets are being moved about: the desktop is not to be clicked through.
            try { if (desktop.appletsLayout.editMode) return true; } catch (e) { }
            try {
                const grid = desktop.folderViewLayer.view.view, at = grid.mapFromItem(desktop, x, y), icon = grid.itemAt(at.x + grid.contentX, at.y + grid.contentY);
                if (icon && !icon.blank) return true;
            } catch (e) { }
            try {
                const widgets = desktop.appletsLayout, at = widgets.mapFromItem(desktop, x, y), found = widgets.childAt(at.x, at.y);
                if (found && found !== desktop.folderViewLayer) return true;
            } catch (e) { }
            return false;
        }
        function covers(x, y, s) {
            return s > 0 && !!parent && (holds(x + s / 2, y + s / 2) || holds(x + s * 0.15, y + s * 0.15) || holds(x + s * 0.85, y + s * 0.15) || holds(x + s * 0.15, y + s * 0.85) || holds(x + s * 0.85, y + s * 0.85));
        }
        function look() { taken = covers(sky.door.x, sky.door.y, sky.door.width); }
        // Looked at every few seconds: icons come and go seldom, and the emblem wanders by a few pixels only.
        // An icon over the emblem's spot moves the emblem to the World's next free spot (sky.covered);
        // only where every spot is covered does the emblem stay a picture.
        Timer { interval: 4000; running: root.placed; repeat: true; triggeredOnStart: true; onTriggered: { sky.coveredTick++; door.look(); } }
        readonly property bool hovered: pointer.hovered && visible
        HoverHandler { id: pointer; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: Desks.wish("next") }
    }
    NoPlace {
        anchors.fill: parent
        visible: !root.placed
        zone: place.zone
    }
}
