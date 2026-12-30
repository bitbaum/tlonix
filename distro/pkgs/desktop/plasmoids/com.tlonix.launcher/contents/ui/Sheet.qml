// The sheet behind the emblem: a line to type in, my row, everything, and at
// the foot who this is and the ways to leave.
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as Controls
import org.kde.coreaddons as KCoreAddons
import org.kde.kirigami as Kirigami
import "shop.js" as Shop
import "words.js" as Words

FocusScope {
    id: sheet
    required property var launcher

    readonly property int across: Math.max(2, Math.floor((width - 2 * edge) / brand.px(104)))
    readonly property int cellW: Math.floor((width - 2 * edge) / across)
    readonly property int cellH: brand.px(104)
    readonly property int edge: 18

    // Never larger than what is free, less the window's own edge and a little air.
    readonly property real mostW: launcher.room.width - 28
    readonly property real mostH: launcher.room.height - 20
    Layout.preferredWidth: Math.min(brand.px(700), mostW)
    Layout.preferredHeight: Math.min(brand.px(620), mostH)
    Layout.minimumWidth: Math.min(brand.px(520), mostW)
    Layout.minimumHeight: Math.min(brand.px(420), mostH)
    Layout.maximumWidth: Math.min(brand.px(1240), mostW)
    Layout.maximumHeight: Math.min(Math.max(brand.px(820), launcher.room.height * 0.8), mostH)
    focus: true
    Keys.onEscapePressed: launcher.expanded = false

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
    // What Virgil is asked, in his own words; and the same as the person reads it.
    readonly property string wish: lacking ? lacking.wish ?? (lacking.web ? "Open " : "Get ") + lacking.name : ""
    readonly property string wished: !lacking ? "" : lacking.wish ? Words.of(lacking.wish) : lacking.web ? Words.t("Open {name}", { name: lacking.name }) : Words.t("Get {name}", { name: lacking.name })
    // What Return would do now, told to who cannot see which one is lit: once
    // the typing or the arrows have come to rest.
    readonly property string chosenTitle: where === "virgil" ? ask.title : where === "get" ? wished
        : where === "found" ? String(foundView.itemAtIndex(at)?.title ?? "") : String(part(where).view.itemAt(at)?.title ?? "")
    onChosenTitleChanged: tell.restart()
    Timer {
        id: tell
        interval: 250
        onTriggered: if (sheet.chosenTitle.length > 0 && sheet.launcher.expanded && line.activeFocus) line.Accessible.announce(sheet.chosenTitle)
    }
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
        if (y < page.contentY) page.contentY = Math.max(0, y - brand.px(30));
        else if (y + cellH > page.contentY + page.height) page.contentY = y + cellH - page.height;
    }
    function run(model, index) {
        if (model && model.trigger(index, "", null) !== false) launcher.expanded = false;
    }
    // What else can be done with the chosen thing, asked from the keyboard.
    function offer() {
        const it = where === "found" ? foundView.itemAtIndex(at) : finding ? null : part(where).view.itemAt(at);
        if (it) it.menu();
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
        // On a very low screen the line gives way before the programs do.
        height: Math.max(52, Math.min(brand.px(64), sheet.height * 0.16))
        readonly property int letters: Math.min(brand.px(25), height * 0.6)
        TextInput {
            id: line
            anchors.left: parent.left
            anchors.leftMargin: sheet.edge + 10
            anchors.right: orb.left
            anchors.rightMargin: 10
            anchors.verticalCenter: parent.verticalCenter
            focus: true
            activeFocusOnTab: true
            clip: true
            color: brand.ink
            selectionColor: Qt.alpha(brand.accent, 0.35)
            selectedTextColor: brand.ink
            font.family: brand.serif
            font.pixelSize: head.letters
            Accessible.name: Words.t("Open a program, or say what you want")
            onTextChanged: sheet.launcher.finder.query = text.trim()
            Keys.priority: Keys.BeforeItem
            Keys.onPressed: event => {
                event.accepted = true;
                const back = Application.layoutDirection === Qt.RightToLeft ? 1 : -1;
                if (event.key === Qt.Key_Down) sheet.step(0, 1);
                else if (event.key === Qt.Key_Up) sheet.step(0, -1);
                else if (event.key === Qt.Key_Left && !sheet.finding) sheet.step(back, 0);
                else if (event.key === Qt.Key_Right && !sheet.finding) sheet.step(-back, 0);
                // Tab goes through what was found; past its ends, and on the first
                // page, to the words around the programs (the arrows are for those).
                else if (event.key === Qt.Key_Tab && sheet.finding && sheet.where !== "virgil") sheet.step(1, 0);
                else if (event.key === Qt.Key_Backtab && sheet.finding && sheet.where !== "found" && (sheet.foundCount > 0 || sheet.where === "virgil" && sheet.lacking)) sheet.step(-1, 0);
                else if (event.key === Qt.Key_Backtab && sheet.finding && sheet.at > 0) sheet.step(-1, 0);
                else if (event.key === Qt.Key_Menu || (event.key === Qt.Key_F10 && event.modifiers & Qt.ShiftModifier)) sheet.offer();
                else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) sheet.go();
                else if (event.key === Qt.Key_Escape) { if (text) text = ""; else sheet.launcher.expanded = false; }
                else event.accepted = false;
            }
            Text {
                anchors.fill: parent
                verticalAlignment: Text.AlignVCenter
                visible: line.text.length === 0
                text: Words.t("Open, find, or ask…")
                elide: Text.ElideRight
                color: brand.inkFaint
                font.family: brand.serif
                font.italic: true
                font.pixelSize: head.letters
            }
        }
        // Virgil: he listens, too.
        Item {
            id: orb
            anchors.right: parent.right
            anchors.rightMargin: sheet.edge + 4 - (width - disc.width) / 2
            anchors.verticalCenter: parent.verticalCenter
            width: Math.max(brand.finger, disc.width)
            height: width
            activeFocusOnTab: true
            Keys.onReturnPressed: sheet.launcher.virgil(line.text)
            Keys.onEnterPressed: sheet.launcher.virgil(line.text)
            Keys.onSpacePressed: sheet.launcher.virgil(line.text)
            Accessible.role: Accessible.Button
            Accessible.name: Words.t("Talk to Virgil")
            Accessible.onPressAction: sheet.launcher.virgil(line.text)
            Rectangle {
                id: disc
                anchors.centerIn: parent
                width: Math.min(brand.px(36), head.height - 8)
                height: width
                radius: width / 2
                color: orbArea.containsMouse || orb.activeFocus ? brand.touch : "transparent"
                border.width: orb.activeFocus ? 1 : 0
                border.color: brand.accent
            }
            Kirigami.Icon { anchors.centerIn: parent; width: disc.width * 26 / 36; height: width; source: "tlonix-virgil"; roundToIconSize: false }
            MouseArea {
                id: orbArea
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: sheet.launcher.virgil(line.text)
            }
            Controls.ToolTip.visible: orbArea.containsMouse
            Controls.ToolTip.delay: 600
            Controls.ToolTip.text: Words.t("Talk to Virgil")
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
        topPadding: look.px(16)
        bottomPadding: 4
        color: look.inkFaint
        font.family: look.serif
        font.italic: true
        font.pixelSize: look.px(16)
    }

    // How far down a list is: a thin line, in a strip that can be taken hold of.
    component Along: Controls.ScrollBar {
        id: along
        readonly property Brand look: Brand {}
        width: 12
        padding: 0
        leftPadding: 7
        background: null
        contentItem: Rectangle { radius: 3; color: along.look.lineStrong; opacity: along.active || along.hovered ? 1 : 0.35 }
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
        Controls.ScrollBar.vertical: Along {}
        Column {
            id: column
            width: page.width
            Title { text: Words.t("Mine"); visible: sheet.mineCount > 0 }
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
            Title { text: Words.t("Lately"); visible: sheet.latelyCount > 0 }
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
                height: Math.max(everything.height, brand.finger)
                Title { id: everything; text: Words.t("Everything") }
                Quiet {
                    anchors.right: parent.right
                    anchors.rightMargin: 24 - reach
                    height: parent.height
                    lower: everything.topPadding + (everything.height - everything.topPadding - everything.bottomPadding - height) / 2
                    reach: brand.px(10)
                    size: 13
                    lit: brand.accent
                    text: Words.t("Get more")
                    Accessible.name: Words.t("Get more programs")
                    onClicked: sheet.launcher.virgil("apps")
                    // Reached with Tab from far below, it comes into sight.
                    onActiveFocusChanged: if (activeFocus) page.contentY = Math.max(0, Math.min(page.contentY, parent.y))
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
        height: Math.max(look.finger, look.px(52))
        radius: look.radius - 4
        color: chosen ? look.touch : "transparent"
        border.width: chosen ? 1 : 0
        border.color: Qt.alpha(look.accent, 0.45)
        Accessible.role: Accessible.Button
        Accessible.name: title
        Accessible.description: note
        Accessible.selectable: true
        Accessible.selected: chosen
        Accessible.onPressAction: picked()
        Kirigami.Icon { x: row.look.px(12); anchors.verticalCenter: parent.verticalCenter; width: row.look.px(30); height: width; source: row.picture; animated: false; roundToIconSize: false }
        Column {
            anchors.verticalCenter: parent.verticalCenter
            x: row.look.px(56)
            width: parent.width - x - 14
            spacing: 1
            Text { width: parent.width; elide: Text.ElideRight; textFormat: Text.PlainText; text: row.title; color: row.look.ink; font.family: row.look.sans; font.pixelSize: row.look.px(14) }
            Text { width: parent.width; elide: Text.ElideRight; textFormat: Text.PlainText; text: row.note; visible: text.length > 0; color: row.look.inkSoft; font.family: row.look.sans; font.pixelSize: row.look.px(12) }
        }
        MouseArea {
            id: hand
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: Qt.PointingHandCursor
            onPositionChanged: mouse => { if (sheet.moved(hand, mouse)) row.pointed(); }
            onClicked: mouse => mouse.button === Qt.RightButton ? row.menu() : row.picked()
            onPressAndHold: row.menu()
        }
    }
    ListView {
        id: foundView
        visible: sheet.finding
        anchors.top: head.bottom
        anchors.topMargin: 10
        // As tall as what was found, so that the two lines below follow at once;
        // with much found, as tall as leaves them in sight.
        height: Math.max(0, Math.min(contentHeight, foot.y - y - 8 - ask.height - (get.visible ? get.height + 2 : 0) - 6))
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.leftMargin: sheet.edge
        anchors.rightMargin: sheet.edge - 12
        clip: true
        Controls.ScrollBar.vertical: Along {}
        boundsBehavior: Flickable.StopAtBounds
        model: sheet.finding ? sheet.found : null
        delegate: Row1 {
            required property int index
            required property var model
            width: foundView.width - 12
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
        title: sheet.wished
        note: sheet.lacking ? Words.of(sheet.lacking.summary) : ""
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
        title: Words.t("Ask Virgil: “{words}”", { words: line.text.trim() })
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
        height: Math.max(48, ways.height + 4)
        Rectangle { width: parent.width; height: 1; color: brand.line }
        Text {
            anchors.left: parent.left
            anchors.leftMargin: 10
            anchors.right: ways.left
            anchors.rightMargin: 6
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            visible: sheet.about.length === 0 && width > brand.px(30)
            text: person.fullName || person.loginName
            textFormat: Text.PlainText
            color: brand.inkSoft
            font.family: brand.serif
            font.italic: true
            font.pixelSize: brand.px(18)
        }
        Text {
            anchors.left: parent.left
            anchors.leftMargin: 10
            anchors.right: ways.left
            anchors.rightMargin: 6
            anchors.verticalCenter: parent.verticalCenter
            elide: Text.ElideRight
            visible: width > brand.px(30)
            text: sheet.about
            textFormat: Text.PlainText
            color: brand.inkSoft
            font.family: brand.sans
            font.pixelSize: brand.px(13)
        }
        // One line of words; two where one is too short for them.
        Flow {
            id: ways
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            width: {
                let sum = 0;
                for (let i = 0; i < endings.count; i++) { const way = endings.itemAt(i); if (way && way.said) sum += way.width; }
                return Math.min(parent.width, sum + 1);
            }
            Repeater {
                id: endings
                model: sheet.launcher.endings
                Quiet {
                    id: way
                    required property int index
                    required property var model
                    readonly property string said: {
                        const kde = model.display;
                        switch (String(model.favoriteId)) {
                        case "lock-screen": return Words.theirs("Lock", kde);
                        case "logout": return Words.theirs("Log out", kde);
                        case "suspend": return Words.theirs("Sleep", kde);
                        case "reboot": return Words.theirs("Restart", kde);
                        case "shutdown": return Words.theirs("Shut down", kde);
                        }
                        return "";
                    }
                    visible: said.length > 0
                    text: said
                    size: 13
                    reach: brand.px(10)
                    onClicked: { sheet.launcher.expanded = false; sheet.launcher.endings.trigger(index, "", null); }
                }
            }
        }
    }
}
