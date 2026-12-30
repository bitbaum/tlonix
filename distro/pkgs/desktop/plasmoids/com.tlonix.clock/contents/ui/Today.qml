// What this day holds: what rings next, the helpers at work, what was missed.
// Each is there only when there is something to say.
import QtQuick
import "clock.js" as Logic
import "shared"
import "words.js" as Words

Column {
    id: today
    required property var bar
    required property date now
    required property real gap
    required property real row
    spacing: gap
    visible: next !== null || helpers.length > 0 || missed.length > 0

    // The alarm or the timer that comes first, if it is within a day.
    readonly property var next: {
        const all = Shared.alarms, soon = [];
        for (const id of all.alarms) { const it = all.things[id]; if (it.enabled && !it.ringing && it.nextRingTime > 0) soon.push({ at: it.nextRingTime * 1000, alarm: true }); }
        for (const id of all.timers) { const it = all.things[id]; if (it.running && !it.ringing) soon.push({ at: it.seen + Logic.remains(it, it.seen) * 1000, alarm: false }); }
        soon.sort((a, b) => a.at - b.at);
        return soon.length && soon[0].at > now.getTime() && soon[0].at < now.getTime() + 86400000 ? soon[0] : null;
    }
    readonly property var here: bar.here
    readonly property var helpers: here.helpers ? here.helpers.rows : []
    readonly property var missed: here.told && here.told.there ? here.told.newest : []

    Brand { id: brand }
    component Head: Text { color: brand.inkFaint; font.family: brand.sans; font.pixelSize: brand.px(11); textFormat: Text.PlainText }
    component Rule: Rectangle { width: today.width; height: 1; color: brand.line }
    component Said: Text { color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(13); textFormat: Text.PlainText; elide: Text.ElideRight }

    function far(at) {
        const m = Math.max(1, Math.round((at - now.getTime()) / 60000));
        return m < 60 ? Words.t("in {n} min", { n: m }) : Words.t("in {h} h {m}", { h: Math.floor(m / 60), m: String(m % 60).padStart(2, "0") });
    }
    function clock(seconds) { return Shared.time(new Date(seconds * 1000)); }
    function doing(it) {
        return it.does === "waits" ? Words.t("Waits for you, since {time}", { time: clock(it.then) })
            : it.does === "works" ? Words.t("Working since {time}", { time: clock(it.then) }) : Words.t("Open since {time}", { time: clock(it.since) });
    }

    Rule { visible: today.next !== null }
    Item {
        visible: today.next !== null
        width: parent.width
        height: Math.max(what.height, when.height)
        Said { id: what; width: parent.width - when.width - brand.px(10); text: !today.next ? "" : today.next.alarm ? Words.t("{time}  Alarm", { time: Shared.time(new Date(today.next.at)) }) : Words.t("{time}  Timer", { time: Shared.time(new Date(today.next.at)) }) }
        Head { id: when; anchors { right: parent.right; baseline: what.baseline } text: today.next ? today.far(today.next.at) : ""; font.pixelSize: brand.px(12) }
    }

    Rule { visible: today.helpers.length > 0 }
    Column {
        visible: today.helpers.length > 0
        width: parent.width
        spacing: brand.px(9)
        Head { text: Words.t("Your helpers") }
        Repeater {
            model: today.helpers.slice(0, 4)
            Item {
                id: one
                required property var modelData
                width: today.width
                height: Math.max(words.height, today.row)
                Rectangle {
                    y: brand.px(5)
                    width: brand.px(8); height: width; radius: width / 2
                    color: one.modelData.does === "works" ? brand.accent : "transparent"
                    border.width: one.modelData.does === "works" ? 0 : 1.5
                    border.color: one.modelData.does === "waits" ? brand.accent : brand.inkFaint
                }
                Column {
                    id: words
                    x: brand.px(20)
                    width: parent.width - x - (go.visible ? go.width + brand.px(14) : 0)
                    spacing: 1
                    Said { width: parent.width; text: today.here.helpers.name(one.modelData) }
                    Head { width: parent.width; wrapMode: Text.Wrap; text: today.doing(one.modelData); font.pixelSize: brand.px(12) }
                }
                Word {
                    id: go
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    visible: one.modelData.session.length > 0
                    color: one.modelData.does === "waits" || activeFocus ? brand.accent : brand.inkSoft
                    text: one.modelData.does === "waits" ? Words.t("Answer") : Words.t("Look")
                    says: Words.t("Go to the helper in {name}", { name: today.here.helpers.name(one.modelData) })
                    onPressed: today.bar.goTo(one.modelData.session)
                }
            }
        }
        Head { visible: today.helpers.length > 4; text: Words.t("and {n} more", { n: today.helpers.length - 4 }) }
    }

    Rule { visible: today.missed.length > 0 }
    Column {
        visible: today.missed.length > 0
        width: parent.width
        spacing: brand.px(7)
        Head { text: Words.t("Missed") }
        Repeater {
            model: today.missed
            Item {
                id: note
                required property var modelData
                width: today.width
                height: line.height
                Said { id: who; width: Math.min(implicitWidth, brand.px(110)); text: note.modelData.who }
                Said { id: line; x: who.width + (who.width ? brand.px(10) : 0); width: at.x - x - brand.px(10); color: brand.inkSoft; text: note.modelData.words }
                Head { id: at; anchors { right: parent.right; baseline: line.baseline } text: Shared.time(new Date(note.modelData.at)) }
            }
        }
        Head { visible: today.missed.length > 0 && today.here.told.unread > today.missed.length; text: today.missed.length ? Words.t("and {n} more", { n: today.here.told.unread - today.missed.length }) : "" }
    }
}
