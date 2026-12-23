// The sheet behind the emblem: a line to type in, my row, everything, and at
// the foot who this is and the ways to leave.
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as Controls
import org.kde.coreaddons as KCoreAddons
import org.kde.kirigami as Kirigami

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
    // The chosen thing: in "mine", "all" or "found"; "virgil" is the line that asks him.
    property string where: "all"
    property int at: 0
    readonly property int mineCount: mineView.count
    readonly property int allCount: allView.count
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

    function fresh() {
        line.text = "";
        launcher.finder.query = "";
        page.contentY = 0;
        first();
        line.forceActiveFocus();
    }
    function first() {
        where = finding ? (foundCount > 0 ? "found" : "virgil") : mineCount > 0 ? "mine" : "all";
        at = 0;
    }
    onFoundCountChanged: if (finding) first()
    onFindingChanged: first()

    function step(dx, dy) {
        if (finding) {
            const to = (where === "virgil" ? foundCount : at) + (dy || dx);
            if (to >= foundCount) where = "virgil";
            else { where = "found"; at = Math.max(0, to); foundView.positionViewAtIndex(at, ListView.Contain); }
            return;
        }
        let to = at + dx + dy * across;
        if (where === "mine") {
            const last = Math.floor((mineCount - 1) / across), row = Math.floor(at / across);
            if (to >= 0 && to < mineCount) at = to;
            else if (dy > 0 && row < last) at = mineCount - 1;
            else if ((dy > 0 || dx > 0) && allCount > 0) { where = "all"; at = dy > 0 ? Math.min(at % across, allCount - 1) : 0; }
        } else {
            if (to >= 0 && to < allCount) at = to;
            else if (dy > 0) at = allCount - 1;
            else if ((dy < 0 || dx < 0) && mineCount > 0) {
                where = "mine";
                const top = Math.floor((mineCount - 1) / across) * across;
                at = dy < 0 ? Math.min(mineCount - 1, top + at % across) : mineCount - 1;
            }
        }
        // Keep it in sight.
        const view = where === "mine" ? mineView : allView;
        const y = view.mapToItem(column, 0, Math.floor(at / across) * cellH).y;
        if (y < page.contentY) page.contentY = Math.max(0, y - 30);
        else if (y + cellH > page.contentY + page.height) page.contentY = y + cellH - page.height;
    }
    function run(model, index) {
        if (model && model.trigger(index, "", null) !== false) launcher.expanded = false;
    }
    function go() {
        if (where === "virgil") launcher.virgil(line.text);
        else if (where === "found") run(found, at);
        else run(where === "mine" ? mine : all, at);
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
                        width: sheet.cellW
                        height: sheet.cellH
                        chosen: sheet.where === "mine" && sheet.at === index
                        onPointed: { sheet.where = "mine"; sheet.at = index; }
                        onPicked: sheet.run(sheet.mine, index)
                        onMenu: more.open(this, sheet.mine, index, model)
                    }
                }
            }
            Title { text: "Everything" }
            Grid {
                columns: sheet.across
                Repeater {
                    id: allView
                    model: sheet.all
                    Tile {
                        width: sheet.cellW
                        height: sheet.cellH
                        chosen: sheet.where === "all" && sheet.at === index
                        onPointed: { sheet.where = "all"; sheet.at = index; }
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
            anchors.fill: parent
            hoverEnabled: true
            acceptedButtons: Qt.LeftButton | Qt.RightButton
            cursorShape: Qt.PointingHandCursor
            onPositionChanged: row.pointed()
            onClicked: mouse => mouse.button === Qt.RightButton ? row.menu() : row.picked()
        }
    }
    ListView {
        id: foundView
        visible: sheet.finding
        anchors.top: head.bottom
        anchors.topMargin: 10
        anchors.bottom: ask.top
        anchors.bottomMargin: 6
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
    // Always in sight, whatever else was found.
    Row1 {
        id: ask
        visible: sheet.finding
        anchors.bottom: foot.top
        anchors.bottomMargin: 8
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
            text: person.fullName || person.loginName
            textFormat: Text.PlainText
            color: brand.inkSoft
            font.family: brand.serif
            font.italic: true
            font.pixelSize: 18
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
