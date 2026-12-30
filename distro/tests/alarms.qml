// The clock's alarms and timers (plasmoids/com.tlonix.clock/contents/ui/shared/Alarms.qml)
// against KClock's own service:  qml --apptype core alarms.qml
// The service is started at 7:29:55 by a clock that is not true, so that an
// alarm for 7:30 rings while one waits. With "elsewhere" it believes to be in
// another time zone.
import QtQml
import "shared"

QtObject {
    id: test
    readonly property Alarms store: Alarms {}
    readonly property bool elsewhere: Qt.application.arguments.indexOf("elsewhere") > 0
    function thing(id) { return store.things[id] || {}; }
    readonly property var alarm: thing(store.alarms[0])
    readonly property var timer: thing(store.timers[0])
    readonly property var once: thing(store.alarms.find(id => store.things[id].daysOfWeek === 0))
    readonly property var daily: thing(store.alarms.find(id => store.things[id].daysOfWeek === 127))
    property int asked: 0

    // [what, what to do, what is true then, seconds it may take]
    readonly property var steps: elsewhere ? [
        ["an alarm in another time zone", () => { store.zone = "A"; store.look(); store.addAlarm(12, 0, 127); }, () => store.alarms.length === 1 && alarm.enabled && store.followed[store.alarms[0]] === "A"],
        ["it is worked out anew once, not again and again", () => { quietly.start(); later.start(); }, () => !quietly.running && store.turn === asked, 4],
        ["gone", () => store.remove(store.alarms[0]), () => store.alarms.length === 0],
    ] : [
        ["KClock is there", () => store.look(), () => store.there && store.heard],
        ["an alarm", () => store.addAlarm(19, 5, 31), () => store.alarms.length === 1 && alarm.hours === 19 && alarm.minutes === 5 && alarm.daysOfWeek === 31 && alarm.enabled],
        ["the same again is the same", () => store.addAlarm(19, 5, 31), () => store.alarms.length === 1, 1],
        ["switched off", () => store.switchAlarm(store.alarms[0], false), () => !alarm.enabled],
        ["set again, it is switched on, not doubled", () => store.addAlarm(19, 5, 31), () => alarm.enabled && store.alarms.length === 1],
        ["an earlier one comes first", () => store.addAlarm(7, 30, 0), () => store.alarms.length === 2 && alarm.hours === 7 && alarm.minutes === 30],
        ["and one for every day at the same time", () => store.addAlarm(7, 30, 127), () => store.alarms.length === 3 && daily.enabled],
        ["both ring", () => {}, () => once.ringing && daily.ringing && store.rings, 24],
        ["stopped, the one for once is over", () => store.stop(once.path.slice(8)), () => !once.ringing && !once.enabled],
        ["five minutes later: it is quiet and stays on", () => store.later(daily.path.slice(8)), () => !store.rings && daily.enabled && daily.snoozedLength > 0],
        ["off", () => store.switchAlarm(daily.path.slice(8), false), () => !daily.enabled],
        ["a timer", () => store.addTimer(1500), () => store.timers.length === 1 && timer.running && timer.elapsed < 5],
        ["a short one comes first, and rings", () => store.addTimer(2), () => store.timers.length === 2 && timer.length === 2 && timer.ringing, 6],
        ["stopped", () => store.stop(store.timers[0]), () => !store.rings],
        ["the same again: one is started, none added", () => store.addTimer(2), () => store.timers.length === 2 && timer.length === 2 && timer.running],
        ["removed while it rings", () => {}, () => timer.ringing, 6],
        ["it is gone, and quiet", () => store.remove(store.timers[0]), () => store.timers.length === 1 && !store.rings],
        ["something it refuses", () => store.ask([["/Alarms", "org.kde.kclock.AlarmModel", "no", "", []]]), () => store.trouble !== ""],
        ["the sentence stays while other things are heard", () => store.read(1), () => store.trouble !== "", 1],
        ["and goes with the next wish", () => store.addTimer(600), () => store.trouble === "" && store.timers.length === 2],
        ["everything removed", () => { for (const id of store.alarms.concat(store.timers)) store.remove(id); }, () => store.alarms.length + store.timers.length === 0],
        ["the service leaves", () => {}, () => !store.watcher.registered, 8],
        ["looking does not start it again", () => { store.look(); quietly.start(); }, () => !quietly.running && !store.watcher.registered && store.trouble === "", 4],
        ["it is started when it is needed", () => store.addAlarm(6, 0, 127), () => store.alarms.length === 1 && alarm.enabled],
        ["it falls while an alarm is set: it is started again", () => { asked = store.turn; console.log("KILL"); }, () => store.turn > asked && store.watcher.registered && alarm.enabled, 8],
        ["gone", () => store.remove(store.alarms[0]), () => store.alarms.length === 0],
    ]
    property int at: -1
    property real since: 0
    readonly property QtObject quietly: Timer { interval: 2500 }
    readonly property QtObject later: Timer { interval: 1200; onTriggered: test.asked = test.store.turn }
    readonly property QtObject steady: Timer {
        interval: 60
        repeat: true
        running: true
        onTriggered: {
            const step = test.at < 0 ? null : test.steps[test.at];
            const took = Date.now() - test.since, holds = step && step[2]();
            // What must be true at once must also stay true for a moment.
            if (step && !holds && took > (step[3] || 5) * 1000) {
                console.log("WRONG " + step[0] + ": " + JSON.stringify([test.store.things, test.store.trouble]));
                Qt.exit(1);
                return;
            }
            if (step && (!holds || took < 400)) return;
            if (step) console.log("ok " + step[0]);
            if (++test.at === test.steps.length) { Qt.exit(0); return; }
            test.since = Date.now();
            test.steps[test.at][1]();
        }
    }
}
