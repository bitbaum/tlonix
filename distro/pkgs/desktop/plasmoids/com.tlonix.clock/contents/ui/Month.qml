// Six weeks around a month. For the keyboard it is one thing: arrows go by
// days and weeks, Page Up and Page Down by months, Home to today.
import QtQuick
import "clock.js" as Logic

FocusScope {
    id: view
    required property date now
    required property int first     // the first day of a week here; 0 is Sunday
    property real cellHeight: brand.px(32)
    property int year: now.getFullYear()
    property int month: now.getMonth()
    property date chosen: Logic.dayOf(now)

    implicitHeight: brand.px(22) + 6 * cellHeight
    Brand { id: brand }

    function show(d) { chosen = d; year = d.getFullYear(); month = d.getMonth(); }
    function today() { show(Logic.dayOf(now)); }
    function turn(by) { const d = new Date(year, month + by, 1, 12); year = d.getFullYear(); month = d.getMonth(); }
    function go(days) { show(new Date(chosen.getFullYear(), chosen.getMonth(), chosen.getDate() + days, 12)); }
    function leap(by) {
        const last = new Date(chosen.getFullYear(), chosen.getMonth() + by + 1, 0, 12).getDate();
        show(new Date(chosen.getFullYear(), chosen.getMonth() + by, Math.min(chosen.getDate(), last), 12));
    }

    activeFocusOnTab: true
    Accessible.role: Accessible.Table
    Accessible.name: chosen.toLocaleDateString(Qt.locale(), Locale.LongFormat)
    Keys.onPressed: event => {
        const days = { [Qt.Key_Left]: -1, [Qt.Key_Right]: 1, [Qt.Key_Up]: -7, [Qt.Key_Down]: 7 }[event.key];
        if (event.modifiers & ~Qt.KeypadModifier) return;
        if (days) go(days);
        else if (event.key === Qt.Key_PageUp) leap(-1);
        else if (event.key === Qt.Key_PageDown) leap(1);
        else if (event.key === Qt.Key_Home) today();
        else return;
        event.accepted = true;
    }

    Grid {
        width: view.width
        columns: 7
        Repeater {
            model: 7
            Text {
                required property int index
                width: view.width / 7
                height: brand.px(22)
                horizontalAlignment: Text.AlignHCenter
                text: Qt.locale().standaloneDayName((view.first + index) % 7, Locale.ShortFormat)
                color: brand.inkFaint
                font.family: brand.sans
                font.pixelSize: brand.px(11)
            }
        }
        Repeater {
            model: Logic.month(view.year, view.month, view.first)
            MouseArea {
                id: cell
                required property date modelData
                readonly property bool isToday: Logic.sameDay(modelData, view.now)
                readonly property bool isChosen: Logic.sameDay(modelData, view.chosen)
                width: view.width / 7
                height: view.cellHeight
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                Accessible.role: Accessible.Button
                Accessible.name: modelData.toLocaleDateString(Qt.locale(), Locale.LongFormat)
                Accessible.onPressAction: view.chosen = modelData
                onClicked: { view.chosen = modelData; view.forceActiveFocus(); }
                Rectangle {
                    anchors.centerIn: parent
                    width: Math.min(view.cellHeight - 2, brand.px(32))
                    height: width
                    radius: width / 2
                    color: cell.isToday ? brand.accent : cell.containsMouse ? brand.touch : "transparent"
                    border.width: cell.isChosen && !cell.isToday ? 1 : 0
                    border.color: brand.accent
                }
                Text {
                    anchors.centerIn: parent
                    text: cell.modelData.getDate()
                    color: cell.isToday ? brand.ground : cell.modelData.getMonth() === view.month ? brand.ink : brand.inkFaint
                    font.family: brand.sans
                    font.pixelSize: brand.px(13)
                }
            }
        }
    }
}
