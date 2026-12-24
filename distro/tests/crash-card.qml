// The notice that a program crashed carries "Find out why", and no other
// notice does (com.tlonix.notices, Card.qml). Two cards with what the
// notification service would say; the button of the first is pressed.
//   qml crash-card.qml -- <the notices' ui folder>
import QtQuick

Item {
    id: top
    width: 400
    height: 400
    readonly property string from: Qt.application.arguments[Qt.application.arguments.length - 1]
    function what(rc, expired) {
        return { type: 1, urgency: 1, applicationName: "Crash Reporting System", applicationIconName: "", iconName: "", summary: "Application Crash", body: "kate crashed",
            notifyRcName: rc, expired: expired, hasDefaultAction: false, actionNames: [], actionLabels: [], closable: true, created: new Date(), updated: new Date(NaN) };
    }
    function find(item, words) {
        if (item.text === words) return item;
        for (const child of item.children) { const hit = find(child, words); if (hit) return hit; }
        return null;
    }
    property var cards: []
    Component.onCompleted: {
        const made = Qt.createComponent("file://" + from + "/Card.qml");
        if (made.status !== Component.Ready) { console.log("did not load: " + made.errorString()); Qt.exit(1); return; }
        const source = { index: () => null, close: () => {} };
        for (const m of [what("drkonqi-coredump-launcher", false), what("drkonqi-coredump-launcher", true), what("plasma_workspace", false)])
            cards.push(made.createObject(top, { index: 0, model: m, source: source, now: new Date(), width: 380 }));
    }
    Timer {
        running: true
        interval: 3000
        onTriggered: {
            const seen = top.cards.map(c => { const b = top.find(c, "Find out why"); return Boolean(b && b.visible); });
            console.log("CARD " + seen.join(" "));
            if (seen[0]) top.find(top.cards[0], "Find out why").clicked();
            done.start();
        }
    }
    Timer { id: done; interval: 3000; onTriggered: Qt.quit() }
}
