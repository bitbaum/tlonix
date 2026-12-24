// The notices of this moment, what weighs most first, then in the order they
// came: a column of cards, no taller than the room there is for it. What does
// not fit waits below, unseen and with its time not running, and comes up when
// a card above it goes.
import QtQuick
import org.kde.notificationmanager as Manager

Item {
    id: pile
    required property var source
    required property var rules
    required property var forward // brings a program's window forward: whether there was one
    property date now
    property bool still: false
    property bool shown: true
    property real spread: 380 // how wide it may be
    property real room: 1000  // how tall it may be
    property int replying: 0
    property int grave: 0

    Brand { id: brand }
    width: Math.min(brand.px(380), spread)
    height: Math.max(1, tall)
    // One card alone must fit as well: with little room it says less of what it has to say.
    readonly property int most: Math.max(1, Math.floor((room - brand.px(160)) / brand.px(18)))
    readonly property int lines: Math.min(6, most)
    // Which cards fit and how tall they are, from the cards themselves: a window that is not
    // shown yet lays nothing out, and it is shown only when it has a height.
    // The card somebody answers or reads to the end is always one of them: those above it
    // wait instead, or it would be gone the moment it grows.
    readonly property var seen: {
        const all = [];
        for (let i = 0; i < cards.count; i++) { const c = cards.itemAt(i); if (c) all.push(c); }
        const size = (from, to) => all.slice(from, to).reduce((sum, c) => sum + c.implicitHeight, 0) + Math.max(0, to - from - 1) * column.spacing;
        const answered = all.findIndex(c => c.answering), used = answered >= 0 ? answered : all.findIndex(c => c.whole);
        let from = 0;
        while (from < used && size(from, used + 1) > room) from++;
        let to = Math.min(from + 1, all.length);
        while (to < all.length && size(from, to + 1) <= room) to++;
        return { from: from, to: to, count: to - from, above: from > 0 ? size(0, from) + column.spacing : 0, tall: size(from, to) };
    }
    readonly property real tall: seen.tall

    Column {
        id: column
        y: -pile.seen.above
        width: parent.width
        spacing: 10
        move: Transition { enabled: !pile.still; NumberAnimation { properties: "y"; duration: 220; easing.type: Easing.OutCubic } }

        Repeater {
            id: cards
            model: pile.source
            onItemAdded: index => {
                if (!pile.source) return;
                const at = pile.source.index(index, 0);
                pile.source.stopTimeout(at); // the time is kept here from now on
                pile.source.playSoundHint(at);
            }
            onItemRemoved: (index, item) => { if (pile.source && !item.job && item.said > 0) pile.source.startTimeout(item.said); }

            Card {
                id: card
                width: column.width
                source: pile.source
                now: pile.now
                wide: false
                canAnswer: true
                lines: pile.lines
                most: pile.most
                height: implicitHeight
                // Its number, kept: when the card goes, the entry it showed is already gone.
                property int said: 0
                pressable: Boolean(model.hasDefaultAction) || Boolean(model.desktopEntry)
                onPressed: {
                    if (model.hasDefaultAction) source.invokeDefaultAction(source.index(index, 0), keep);
                    else if (pile.forward(String(model.desktopEntry)) && !model.resident) source.close(source.index(index, 0));
                }
                onAnsweringChanged: pile.replying += answering ? 1 : -1
                onGraveChanged: pile.grave += grave ? 1 : -1
                Component.onCompleted: {
                    said = Number(model.notificationId) || 0;
                    if (grave) pile.grave++;
                    if (!job && model.desktopEntry && !model.notifyRcName) {
                        // So that it can be found in System Settings later.
                        pile.rules.registerKnownApplication(model.desktopEntry);
                        pile.rules.save();
                    }
                }
                Component.onDestruction: {
                    if (answering) pile.replying--;
                    if (grave) pile.grave--;
                }

                // How long it stays: what the program asks for, else what the settings say. Never while the pointer is on it, or after a finger asked for more.
                readonly property int stays: {
                    const usual = pile.rules.popupTimeout + ((model.urls ?? []).length > 0 ? 5000 : 0);
                    if (job) return model.jobState === Manager.Notifications.JobStateStopped || !pile.rules.permanentJobPopups ? usual : 0;
                    return model.timeout === -1 ? usual : model.timeout;
                }
                Timer {
                    interval: Math.max(1, card.stays)
                    running: card.stays > 0 && pile.shown && card.index >= pile.seen.from && card.index < pile.seen.to && !card.hovered && !card.held && !card.whole && !card.answering
                    onTriggered: {
                        if (card.job && card.model.jobState !== Manager.Notifications.JobStateStopped) card.model.dismissed = true;
                        else if (card.model.resident || (card.actionable && !card.model.transient)) card.model.expired = true;
                        else card.source.expire(card.source.index(card.index, 0));
                    }
                }
                onHoveredChanged: if (hovered) model.read = true

                opacity: 0
                NumberAnimation on opacity { to: 1; duration: pile.still ? 0 : 240; easing.type: Easing.OutCubic }
            }
        }
    }
}
