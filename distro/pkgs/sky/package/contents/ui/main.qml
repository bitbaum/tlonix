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
import "words.js" as Words

WallpaperItem {
    id: root

    Place { id: place }
    readonly property bool auto: root.configuration.AutoLocation
    // A place given in the settings always counts; one taken from the time
    // zone only if that zone names a city.
    readonly property bool placed: !auto || place.known
    // Somebody who reads larger letters gets the sky's few words larger too (the bounds are the login's, shared/Brand.qml).
    readonly property real points: Kirigami.Theme.defaultFont.pointSize
    readonly property real letters: points > 0 ? Math.max(0.9, Math.min(2, points / 10)) : 1
    function tenth(v) { return Math.round(v * 10) / 10; }

    // ── another World ───────────────────────────────────────────────────
    // "The next one" is a wish, not a place. Made on a desktop (the emblem,
    // the menu) it reaches every desktop of this shell through desks.js; made
    // outside (the key, tlonix-sky) it arrives as a change of the setting
    // "Wish". Either way it is answered by writing the World after the one
    // shown, and that is what stays written.
    readonly property string world: String(root.configuration.World).trim()
    // The locked screen, left alone, wanders from World to World. That is a
    // visit, not a wish: nothing is written, and the desktop stays where it was.
    property string visiting: ""
    readonly property string placeName: sky.worldTitle
    function wander() { if (root.placed) visiting = sky.next(); }
    readonly property string wish: root.configuration.Wish
    property bool up: false
    Component.onCompleted: { up = true; if (dayOver) Qt.callLater(go, "today"); }
    // (Later: not inside the script that is writing the wish.)
    onWishChanged: if (up && wish) Qt.callLater(go, "next")
    readonly property string desk: sky.desk
    onDeskChanged: if (desk) Desks.listen(desk, go)
    // There is a new World every day. A step through the door is for the day
    // it was made on; a World chosen in the settings or asked of Virgil stays.
    readonly property bool dayOver: root.configuration.WorldDay > 0 && root.configuration.WorldDay !== sky.utcDay
    onDayOverChanged: if (up && dayOver) Qt.callLater(go, "today")
    function go(where) {
        const to = where === "next" ? sky.next() : where;
        if (to === world) return;
        // Written twice, the first time with a space after it (which is not
        // read). Plasma saves a setting only if it differs from what Plasma
        // itself last read or saved, and a script (Virgil, tlonix-sky) may
        // have written another World since without that being noticed: the
        // World wished for now could then stay unsaved, and the desktop come
        // back from a restart somewhere else.
        root.configuration.World = to + " "; root.configuration.WorldDay = -1; root.configuration.writeConfig();
        root.configuration.World = to; root.configuration.WorldDay = to === "today" ? 0 : sky.utcDay; root.configuration.writeConfig();
    }
    // Written down for the World's music. (A visit on the locked screen is no change of place.)
    readonly property string shownWorld: sky.entry ? sky.entry.id : ""
    onShownWorldChanged: if (visiting === "" && shownWorld !== root.configuration.Shown) Qt.callLater(noteWorld)
    function noteWorld() {
        if (visiting !== "") return;
        root.configuration.Shown = shownWorld;
        root.configuration.writeConfig();
    }
    // Lazily launch a Tlonix desktop command (Virgil, Klangy) without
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
            text: Words.t("Another World")
            icon.name: "preferences-desktop-wallpaper"
            visible: root.placed
            onTriggered: Desks.wish("next")
        },
        PlasmaCore.Action {
            text: Words.t("Today’s World")
            icon.name: "view-calendar-day"
            visible: root.placed && root.world !== "today" && root.world !== "auto"
            onTriggered: Desks.wish("today")
        },
        PlasmaCore.Action {
            text: Words.t("Open Virgil")
            icon.name: "tlonix-virgil"
            onTriggered: root.launch("tlonix-guide open")
        },
        PlasmaCore.Action {
            // No window: on its own, so that it goes on when the desktop starts anew.
            text: Words.t("Play or pause this World’s music")
            icon.name: "media-playback-start"
            onTriggered: root.launch("systemd-run --user --collect --quiet tlonix-world-music toggle")
        },
        PlasmaCore.Action {
            text: Words.t("Open {name}", { name: "Klangy" })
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
        world: root.visiting || root.world
        quality: root.configuration.Quality
        look: root.configuration.Look
        learnt: root.configuration.Learnt
        onLearned: what => { root.configuration.Learnt = what; root.configuration.writeConfig(); }
        own: root.configuration.OwnWorlds
        emblemOn: root.configuration.Emblem
        hovered: door.hovered
        letters: root.letters
        covered: (x, y, w, h) => door.covers(x, y, w, h)
    }
    // The wallpaper lies under everything the desktop holds (its icons take
    // the pointer first), so the emblem could never feel the pointer. This
    // small, empty thing can: it is as big as the emblem (or a finger), lies over it, and is
    // handed to the desktop itself to keep on top. It never lies over an icon
    // or a widget: the sky keeps the emblem out of their way (sky.covered),
    // and that is the only place where it is decided.
    Item {
        id: door
        parent: root.parent
        z: 999
        x: sky.door.x; y: sky.door.y; width: sky.door.width; height: sky.door.height
        visible: root.placed && width > 0 && !arranging
        // Widgets are being moved about: the desktop is not to be clicked through.
        readonly property bool arranging: { try { return Boolean(root.parent.appletsLayout.editMode); } catch (e) { return false; } }
        // Is something of the desktop's at this point? Asked of Plasma's own desktop (its Folder View and its
        // widgets); a desktop that is built otherwise is taken to be empty here.
        function holds(x, y) {
            const desktop = root.parent;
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
        // Nine points of the rectangle: an icon's cell is larger than the gaps between them.
        function covers(x, y, w, h) {
            return !!parent && [0, 0.5, 1].some(i => [0, 0.5, 1].some(j => holds(x + w * i, y + h * j)));
        }
        // Looked at every few seconds: icons come and go seldom.
        Timer { interval: 4000; running: root.placed; repeat: true; triggeredOnStart: true; onTriggered: sky.coveredTick++ }
        readonly property bool hovered: pointer.hovered && visible
        HoverHandler { id: pointer; cursorShape: Qt.PointingHandCursor }
        TapHandler { onTapped: Desks.wish("next") }
    }
    NoPlace {
        anchors.fill: parent
        visible: !root.placed
        zone: place.zone
        letters: root.letters
    }
}
