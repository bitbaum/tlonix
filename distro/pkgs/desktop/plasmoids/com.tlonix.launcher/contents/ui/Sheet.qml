// The sheet behind the emblem: a line to type in, my row, everything, and at
// the foot who this is and the ways to leave.
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as Controls
import org.kde.coreaddons as KCoreAddons
import org.kde.kirigami as Kirigami
import "shop.js" as Shop

FocusScope {
    id: sheet
    required property var launcher

    readonly property int across: 6
    readonly property int cellW: Math.floor((width - 2 * edge) / across)
    readonly property int cellH: 104
    readonly property int edge: 18

    Layout.preferredWidth: 700
    Layout.preferredHeight: 620
    Layout.minimumWidth: 520
    Layout.minimumHeight: 420
    Layout.maximumWidth: 900
    Layout.maximumHeight: 820
    focus: true

    Brand { id: brand }
    KCoreAddons.KUser { id: person }
    More {
        id: more
        favorites: sheet.launcher.programs.favoritesModel
        onDone: sheet.launcher.expanded = false
    }

    // ── what is shown, and what is chosen ───────────────────────────────
    readonly property bool finding: line.text.trim().length > 0
    readonly property var mine: launcher.programs.favoritesModel
    property var all: null
    readonly property var found: launcher.finder.count > 0 ? launcher.finder.modelForRow(0) : null
    // A program that is not here, but that Virgil can get: by its name, or by
    // the name people know it under ("whatsapp", "word", "photoshop").
    readonly property var lacking: {
        const app = finding ? Shop.named(line.text) : null;
        for (let i = 0; app && i < foundCount; i++)
            if (String(foundView.itemAtIndex(i)?.title ?? "").toLowerCase() === app.name.toLowerCase()) return null;
        return app;
    }
    readonly property string wish: lacking ? lacking.wish ?? (lacking.web ? "Open " : "Get ") + lacking.name : ""
    // The chosen thing: in "mine", "lately", "all" or "found"; "get" is the program that
    // is not here yet, "virgil" the line that asks him.
    property string where: "all"
    property int at: 0
    // Once something is pointed at, the foot says what it is for.
    property bool pointing: false
    readonly property string about: pointing && !finding ? String(part(where).view.itemAt(at)?.about ?? "") : ""
    readonly property int mineCount: mineView.count
    readonly property int latelyCount: Math.min(across, latelyView.count)
    readonly property int allCount: allView.count
    // The parts of the first page, from the top.
    readonly property var parts: [
        { name: "mine", view: mineView, model: mine, count: mineCount },
        { name: "lately", view: latelyView, model: launcher.lately, count: latelyCount },
        { name: "all", view: allView, model: all, count: allCount }
    ]
    function part(name) { return parts.find(p => p.name === name) ?? parts[2]; }
    readonly property int foundCount: finding ? foundView.count : 0

    function refresh() { all = launcher.programs.modelForRow(0); }
    Connections {
        target: sheet.launcher.programs
        function onRefreshed() { sheet.refresh(); }
    }
    Connections {
        target: sheet.launcher
        function onExpandedChanged() { if (sheet.launcher.expanded) sheet.fresh(); }
    }
    Component.onCompleted: { launcher.programs.refresh(); refresh(); fresh(); }

    // Only a hand that moves the pointer chooses. When rows come and go under
    // one that lies still, they are told of a "move" as well, so where it
    // lies in the window is what counts, not where in the row.
    property point lay: Qt.point(-1, -1)
    function moved(area, mouse) {
        const p = area.mapToItem(null, mouse.x, mouse.y);
        const did = lay.x >= 0 && Math.abs(p.x - lay.x) + Math.abs(p.y - lay.y) > 1;
        if (did || lay.x < 0) lay = Qt.point(p.x, p.y);
        return did;
    }

    function fresh() {
        lay = Qt.point(-1, -1);
        line.text = "";
        launcher.finder.query = "";
        page.contentY = 0;
        pointing = false;
        first();
        line.forceActiveFocus();
    }
    function first() {
        where = finding ? (foundCount > 0 ? "found" : lacking ? "get" : "virgil") : mineCount > 0 ? "mine" : "all";
        at = 0;
    }
    onFoundCountChanged: if (finding) first()
    onFindingChanged: first()
    onLackingChanged: if (finding && where !== "found") first()

    function step(dx, dy) {
        if (finding) {
            const rest = lacking ? ["get", "virgil"] : ["virgil"];
            const to = (where === "found" ? at : foundCount + rest.indexOf(where)) + (dy || dx);
            if (to >= foundCount) where = rest[Math.min(rest.length - 1, to - foundCount)];
            else { where = "found"; at = Math.max(0, to); foundView.positionViewAtIndex(at, ListView.Contain); }
            return;
        }
        pointing = true;
        const some = parts.filter(p => p.count > 0);
        const i = some.findIndex(p => p.name === where);
        if (i < 0) return;
        const to = at + dx + dy * across;
        const row = Math.floor(at / across), last = Math.floor((some[i].count - 1) / across);
        if (to >= 0 && to < some[i].count) at = to;
        else if (dy > 0 && row < last) at = some[i].count - 1;
        else if ((dy > 0 || dx > 0) && i < some.length - 1) {
            where = some[i + 1].name;
            at = dy > 0 ? Math.min(at % across, some[i + 1].count - 1) : 0;
        } else if (dy > 0) at = some[i].count - 1;
        else if ((dy < 0 || dx < 0) && i > 0) {
            const up = some[i - 1];
            where = up.name;
            at = dy < 0 ? Math.min(up.count - 1, Math.floor((up.count - 1) / across) * across + at % across) : up.count - 1;
        }
        // Keep it in sight.
        const y = part(where).view.parent.mapToItem(column, 0, Math.floor(at / across) * cellH).y;
        if (y < page.contentY) page.contentY = Math.max(0, y - 30);
        else if (y + cellH > page.contentY + page.height) page.contentY = y + cellH - page.height;
    }
    function run(model, index) {
        if (model && model.trigger(index, "", null) !== false) launcher.expanded = false;
    }
    function go() {
        if (where === "virgil") launcher.virgil(line.text);
        else if (where === "get") launcher.virgil(wish);
        else if (where === "found") run(found, at);
        else run(part(where).model, at);
    }

    // ── the line ────────────────────────────────────────────────────────
    Item {
        id: head
        anchors.top: parent.top
        anchors.left: parent.left
        anchors.right: parent.right
        height: 64
        TextInput {
            id: line
            anchors.left: parent.left
            anchors.leftMargin: sheet.edge + 10
            anchors.right: orb.left
            anchors.rightMargin: 14
            anchors.verticalCenter: parent.verticalCenter
            focus: true
            clip: true
            color: brand.ink
            selectionColor: Qt.alpha(brand.accent, 0.35)
            selectedTextColor: brand.ink
            font.family: brand.serif
            font.pixelSize: 25
            Accessible.name: "Open a program, or say what you want"
            onTextChanged: sheet.launcher.finder.query = text.trim()
            Keys.priority: Keys.BeforeItem
            Keys.onPressed: event => {
                event.accepted = true;
                const back = Application.layoutDirection === Qt.RightToLeft ? 1 : -1;
                if (event.key === Qt.Key_Down) sheet.step(0, 1);
                else if (event.key === Qt.Key_Up) sheet.step(0, -1);
                else if (event.key === Qt.Key_Left && !sheet.finding) sheet.step(back, 0);
                else if (event.key === Qt.Key_Right && !sheet.finding) sheet.step(-back, 0);
                else if (event.key === Qt.Key_Tab) sheet.step(1, 0);
                else if (event.key === Qt.Key_Backtab) sheet.step(-1, 0);
                else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) sheet.go();
                else if (event.key === Qt.Key_Escape) { if (text) text = ""; else sheet.launcher.expanded = false; }
                else event.accepted = false;
            }
            Text {
                anchors.fill: parent
                verticalAlignment: Text.AlignVCenter
                visible: line.text.length === 0
                text: "Open, find, or ask…"
                color: brand.inkFaint
                font.family: brand.serif
                font.italic: true
                font.pixelSize: 25
            }
        }
        // Virgil: he listens, too.
        Item {
            id: orb
            anchors.right: parent.right
            anchors.rightMargin: sheet.edge + 4
            anchors.verticalCenter: parent.verticalCenter
            width: 36
            height: 36
            Accessible.role: Accessible.Button
            Accessible.name: "Talk to Virgil"
            Rectangle { anchors.fill: parent; radius: 18; color: orbArea.containsMouse ? brand.touch : "transparent" }
            Kirigami.Icon { anchors.centerIn: parent; width: 26; height: 26; source: "tlonix-virgil"; roundToIconSize: false }
            MouseArea {
                id: orbArea
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: sheet.launcher.virgil(line.text)
            }
            Controls.ToolTip.visible: orbArea.containsMouse
            Controls.ToolTip.delay: 600
            Controls.ToolTip.text: "Talk to Virgil"
        }
        Rectangle {
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.leftMargin: sheet.edge
            anchors.rightMargin: sheet.edge
            height: 1
            color: brand.line
        }
    }

    component Title: Text {
        readonly property Brand look: Brand {}
        leftPadding: 10
        topPadding: 16
        bottomPadding: 4
        color: look.inkFaint
        font.family: look.serif
        font.italic: true
        font.pixelSize: 16
    }

    // ── my row, and everything ──────────────────────────────────────────
    Flickable {
        id: page
        visible: !sheet.finding
        anchors.top: head.bottom
        anchors.bottom: foot.top
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sheet.edge
        anchors.rightMargin: sheet.edge - 12
        contentWidth: width
        contentHeight: column.implicitHeight + 12
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Controls.ScrollBar.vertical: Controls.ScrollBar { id: bar; width: 5; background: null; policy: Controls.ScrollBar.AsNeeded
            contentItem: Rectangle { radius: 3; color: brand.lineStrong; opacity: bar.active || bar.hovered ? 1 : 0.35 }
        }
        Column {
            id: column
            width: page.width
            Title { text: "Mine"; visible: sheet.mineCount > 0 }
            Grid {
                columns: sheet.across
                Repeater {
                    id: mineView
                    model: sheet.mine
                    Tile {
                        moved: sheet.moved
                        width: sheet.cellW
                        height: sheet.cellH
                        chosen: sheet.where === "mine" && sheet.at === index
                        onPointed: { sheet.where = "mine"; sheet.at = index; sheet.pointing = true; }
                        onPicked: sheet.run(sheet.mine, index)
                        onMenu: more.open(this, sheet.mine, index, model)
                    }
                }
            }
            Title { text: "Lately"; visible: sheet.latelyCount > 0 }
            Grid {
                columns: sheet.across
                Repeater {
                    id: latelyView
                    model: sheet.launcher.lately
                    Tile {
                        visible: index < sheet.across
                        moved: sheet.moved
                        width: sheet.cellW
                        height: sheet.cellH
                        chosen: sheet.where === "lately" && sheet.at === index
                        onPointed: { sheet.where = "lately"; sheet.at = index; sheet.pointing = true; }
                        onPicked: sheet.run(sheet.launcher.lately, index)
                        onMenu: more.open(this, sheet.launcher.lately, index, model)
                    }
                }
            }
            Item {
                width: parent.width
                height: everything.height
                Title { id: everything; text: "Everything" }
                Text {
                    anchors.right: parent.right
                    anchors.rightMargin: 24
                    anchors.baseline: everything.baseline
                    text: "Get more"
                    color: moreArea.containsMouse ? brand.accent : brand.inkSoft
                    font.family: brand.sans
                    font.pixelSize: 13
                    Accessible.role: Accessible.Button
                    Accessible.name: "Get more programs"
                    MouseArea {
                        id: moreArea
                        anchors.fill: parent
                        anchors.margins: -8
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: sheet.launcher.virgil("apps")
                    }
                }
            }
            Grid {
                columns: sheet.across
                Repeater {
                    id: allView
                    model: sheet.all
                    Tile {
                        moved: sheet.moved
                        width: sheet.cellW
                        height: sheet.cellH
                        chosen: sheet.where === "all" && sheet.at === index
                        onPointed: { sheet.where = "all"; sheet.at = index; sheet.pointing = true; }
                        onPicked: sheet.run(sheet.all, index)
                        onMenu: more.open(this, sheet.all, index, model)
                    }
                }
            }
        }
    }

    // ── what was found, and Virgil for the rest ─────────────────────────
    component Row1: Rectangle {
        id: row
        property bool chosen: false
        property var picture
        property string title
        property string note
        signal picked()
        signal pointed()
        signal menu()
        readonly property Brand look: Brand {}
        height: 52
        radius: look.radius - 4
        color: chosen ? look.touch : "transparent"
        border.width: chosen ? 1 : 0
        border.color: Qt.alpha(look.accent, 0.45)
        Accessible.role: Accessible.Button
        Accessible.name: title
        Accessible.onPressAction: picked()
        Kirigami.Icon { x: 12; anchors.verticalCenter: parent.verticalCenter; width: 30; height: 30; source: row.picture; animated: false; roundToIconSize: false }
        Column {
            anchors.verticalCenter: parent.verticalCenter
            x: 56
            width: parent.width - x - 14
            spacing: 1
            Text { width: parent.width; elide: Text.ElideRight; textFormat: Text.PlainText; text: row.title; color: row.look.ink; font.family: row.look.sans; font.pixelSize: 14 }
            Text { width: parent.width; elide: Text.ElideRight; textFormat: Text.PlainText; text: row.note; visible: text.length > 0; color: row.look.inkSoft; font.family: row.look.sans; font.pixelSize: 12 }
        }
        MouseArea {
            id: hand
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: Qt.PointingHandCursor
            onPositionChanged: mouse => { if (sheet.moved(hand, mouse)) row.pointed(); }
            onClicked: mouse => mouse.button === Qt.RightButton ? row.menu() : row.picked()
        }
    }
    ListView {
        id: foundView
        visible: sheet.finding
        anchors.top: head.bottom
        anchors.topMargin: 10
        // As tall as what was found, so that the two lines below follow at once;
        // with much found, as tall as leaves them in sight.
        height: Math.min(contentHeight, foot.y - y - 8 - ask.height - (get.visible ? get.height + 2 : 0) - 6)
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sheet.edge
        anchors.rightMargin: sheet.edge
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        model: sheet.finding ? sheet.found : null
        delegate: Row1 {
            required property int index
            required property var model
            width: foundView.width
            chosen: sheet.where === "found" && sheet.at === index
            picture: model.decoration
            title: String(model.display ?? "")
            note: String(model.description ?? "")
            onPointed: { sheet.where = "found"; sheet.at = index; }
            onPicked: sheet.run(sheet.found, index)
            onMenu: more.open(this, sheet.found, index, model)
        }
    }
    // Not here yet. Virgil shows the ways to have it; nothing is installed
    // before a yes.
    Row1 {
        id: get
        visible: sheet.finding && sheet.lacking !== null
        anchors.top: foundView.bottom
        anchors.topMargin: foundView.count > 0 ? 6 : 0
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sheet.edge
        anchors.rightMargin: sheet.edge
        chosen: sheet.where === "get"
        picture: sheet.lacking?.picture ?? (sheet.lacking?.web ? "applications-internet" : "tlonix-get")
        title: sheet.wish
        note: sheet.lacking?.summary ?? ""
        onPointed: sheet.where = "get"
        onPicked: sheet.launcher.virgil(sheet.wish)
    }
    // Always in sight, whatever else was found.
    Row1 {
        id: ask
        visible: sheet.finding
        anchors.top: get.visible ? get.bottom : foundView.bottom
        anchors.topMargin: get.visible ? 2 : foundView.count > 0 ? 6 : 0
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sheet.edge
        anchors.rightMargin: sheet.edge
        chosen: sheet.where === "virgil"
        picture: "tlonix-virgil"
        title: "Ask Virgil: “" + line.text.trim() + "”"
        onPointed: sheet.where = "virgil"
        onPicked: sheet.launcher.virgil(line.text)
    }

    // ── who, and the ways to leave ──────────────────────────────────────
    Item {
        id: foot
        anchors.bottom: parent.bottom
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sheet.edge
        anchors.rightMargin: sheet.edge
        height: 48
        Rectangle { width: parent.width; height: 1; color: brand.line }
        Text {
            anchors.left: parent.left
            anchors.leftMargin: 10
            anchors.right: ways.left
            anchors.rightMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            visible: sheet.about.length === 0
            text: person.fullName || person.loginName
            textFormat: Text.PlainText
            color: brand.inkSoft
            font.family: brand.serif
            font.italic: true
            font.pixelSize: 18
        }
        Text {
            anchors.left: parent.left
            anchors.leftMargin: 10
            anchors.right: ways.left
            anchors.rightMargin: 16
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            text: sheet.about
            textFormat: Text.PlainText
            color: brand.inkSoft
            font.family: brand.sans
            font.pixelSize: 13
        }
        Row {
            id: ways
            anchors.right: parent.right
            anchors.rightMargin: 10
            anchors.verticalCenter: parent.verticalCenter
            spacing: 20
            layoutDirection: Qt.LeftToRight
            Repeater {
                model: sheet.launcher.endings
                Text {
                    id: way
                    required property int index
                    required property var model
                    readonly property string said: ({ "lock-screen": "Lock", "logout": "Log out", "suspend": "Sleep", "reboot": "Restart", "shutdown": "Shut down" })[String(model.favoriteId)] ?? ""
                    visible: said.length > 0
                    text: said
                    color: wayArea.containsMouse ? brand.ink : brand.inkSoft
                    font.family: brand.sans
                    font.pixelSize: 13
                    Accessible.role: Accessible.Button
                    Accessible.name: said
                    MouseArea {
                        id: wayArea
                        anchors.fill: parent
                        anchors.margins: -8
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: { sheet.launcher.expanded = false; sheet.launcher.endings.trigger(way.index, "", null); }
                    }
                }
            }
        }
    }
}
