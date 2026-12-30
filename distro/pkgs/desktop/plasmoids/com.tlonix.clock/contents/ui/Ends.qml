// Two ends of a row: words at the left, what is pressed at the right. Where
// they do not fit beside each other, the right one goes below.
import QtQuick

Item {
    id: ends
    default property alias start: first.data    // one thing, as wide as it is given
    property alias end: second.data             // words to press
    required property real wants                // the width the left one would like
    property real least: 0                      // how tall the row is at the least
    Brand { id: brand }
    readonly property real gap: brand.px(14)
    readonly property bool below: second.width > 0 && wants + gap + second.width > width
    width: parent.width
    height: below ? first.height + brand.px(4) + Math.max(second.height, least) : Math.max(first.height, second.height, least)
    Item {
        id: first
        width: ends.below || second.width === 0 ? ends.width : ends.width - second.width - ends.gap
        height: childrenRect.height
        y: ends.below ? 0 : Math.round((ends.height - height) / 2)
    }
    Row {
        id: second
        spacing: brand.px(18)
        x: ends.width - width
        y: ends.below ? Math.round(ends.height - (Math.max(height, ends.least) + height) / 2) : Math.round((ends.height - height) / 2)
    }
}
