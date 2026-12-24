// Alarms and timers, as KClock's own service keeps them: it rings them with
// this panel closed, and with the bar gone too. Nothing is drawn here:
// distro/tests/alarms.qml tries it against the real service.
//
// The service leaves by itself when nothing is switched on, and the bus starts
// it again when it is asked something. So it is asked only for what cannot be
// known without it.
import QtQml
import org.kde.plasma.workspace.dbus as DBus
import "../clock.js" as Logic
import "words.js" as Words

QtObject {
    id: store

    property bool there: false      // KClock is on this computer
    property var things: ({})       // every alarm and timer by its name, as last heard
    property var alarms: []         // names, by the hour
    property var timers: []         // names, the next to ring first
    property string trouble: ""     // stays until something else is asked for
    readonly property bool rings: alarms.concat(timers).some(id => things[id].ringing)
    property string zone: ""        // where the computer is: an alarm follows it

    readonly property string service: "org.kde.kclockd"
    function call(path, face, member, signature, args, then, failed) {
        DBus.SessionBus.asyncCall({ service: path === "/" ? "org.freedesktop.DBus" : service, path: path, iface: face, member: member,
                                    signature: signature ? "(" + signature + ")" : "", arguments: args },
            answer => then(Logic.plain({ it: answer.value }).it), answer => failed(answer.error.name));
    }

    // ── a computer nobody touches goes to sleep, and a sleeping one rings nothing ──
    // So it stays awake while a timer runs. The screen may still go dark, and
    // closing the lid still sleeps. Plasma forgets this if the desktop goes.
    readonly property bool runs: timers.some(id => things[id].running)
    property int hold: 0            // the number it was given; 0: none
    property bool holding: false    // asked, and not answered yet
    onRunsChanged: awaken()
    function awaken() {
        if (holding || runs === hold > 0) return;
        const face = "org.freedesktop.PowerManagement.Inhibit";
        const ask = (member, signature, args, then) => {
            holding = true;
            DBus.SessionBus.asyncCall({ service: "org.freedesktop.PowerManagement", path: "/org/freedesktop/PowerManagement/Inhibit", iface: face, member: member, signature: signature, arguments: args },
                answer => { holding = false; hold = then(answer); awaken(); }, () => { holding = false; if (!runs) hold = 0; });
        };
        if (runs) ask("Inhibit", "(ss)", [Words.t("Clock"), Words.t("A timer is running")], answer => Number(Logic.plain({ it: answer.value }).it));
        else ask("UnInhibit", "(u)", [new DBus.uint32(hold)], () => 0);
    }

    // ── listening ───────────────────────────────────────────────────────────
    property bool heard: false      // something was read since the desktop started
    property int turn: 0
    function look() {
        call("/", "org.freedesktop.DBus", "ListActivatableNames", "", [], names => {
            there = watcher.registered || names.indexOf(service) >= 0;
            if (there && (watcher.registered || !heard)) read(1);
        }, () => {});
    }
    /** Something is switched on, so the service has to be there. */
    function awake() { return Object.keys(things).some(id => things[id].enabled || things[id].running || things[id].ringing); }
    function read(again) {
        const mine = ++turn, got = {};
        let waits = 2, lost = false;
        const done = () => {
            if (--waits || mine !== turn) return;
            // It leaves when nothing is switched on: then there is nothing to hear.
            if (lost && heard && !awake()) return;
            // It was just leaving: asked once more, it is started again.
            if (lost && again) { retry.start(); return; }
            if (lost) { trouble = Words.t("The clock service does not answer."); return; }
            heard = true;
            keep(got);
        };
        for (const kind of ["Alarm", "Timer"])
            call("/" + kind + "s", "org.freedesktop.DBus.Introspectable", "Introspect", "", [], xml => {
                for (const id of Logic.below(xml)) {
                    waits++;
                    one(kind, id, v => { if (v) got[id] = v; done(); });
                }
                done();
            }, () => { lost = true; done(); });
    }
    function one(kind, id, then) {
        const path = "/" + kind + "s/" + id, none = () => then(null);
        call(path, "org.freedesktop.DBus.Properties", "GetAll", "s", ["org.kde.kclock." + kind], map => {
            const v = Logic.plain(map);
            v.kind = kind;
            v.path = path;
            if (kind === "Alarm") then(v);
            // A timer's "timeCompleted" is when it was started; how long it has run is asked for by name.
            else call(path, "org.kde.kclock.Timer", "elapsed", "", [], n => { v.elapsed = n; v.seen = Date.now(); then(v); }, none);
        }, none);
    }
    /** The names are a new list only if they are others: a row that is drawn again loses the keyboard. */
    function keep(all) {
        const names = kind => Object.keys(all).filter(id => all[id].kind === kind), now = Date.now();
        const rest = v => v.ringing ? -1 : v.running ? Logic.remains(v, now) : 1e9 + v.length;
        const a = names("Alarm").sort((x, y) => all[x].hours * 60 + all[x].minutes - all[y].hours * 60 - all[y].minutes || (x < y ? -1 : 1));
        const t = names("Timer").sort((x, y) => rest(all[x]) - rest(all[y]) || (x < y ? -1 : 1));
        // Both lists point into `things`, so it is never without what they name.
        things = Object.assign({}, things, all);
        if (a.join() !== alarms.join()) alarms = a;
        if (t.join() !== timers.join()) timers = t;
        const before = things0;
        things0 = things = all;
        a.forEach(follow);
        // One that rings once is over when it falls silent, here or by the button
        // on its notice. KClock means to switch it off and may leave it on (26.08
        // reads a value it never set): it would ring again the next day.
        for (const id of a) {
            const v = all[id];
            if (before[id] && before[id].ringing && !v.ringing && v.enabled && !v.daysOfWeek && !v.snoozedLength) run([enable(v, false)]);
        }
    }
    property var things0: ({})      // as they were before what was heard last
    // The service works out once when an alarm rings next, and does not hear
    // that the computer went to another time zone. Off and on, it works it out again.
    property var followed: ({})
    function follow(id) {
        const v = things[id], next = new Date(v.nextRingTime * 1000);
        if (!v.enabled || v.ringing || v.snoozedLength || !v.nextRingTime || followed[id] === zone) return;
        if (next.getHours() === v.hours && next.getMinutes() === v.minutes) return;
        followed[id] = zone;
        run([enable(v, false), enable(v, true)]);
    }
    onZoneChanged: if (heard) look()

    readonly property QtObject watcher: DBus.DBusServiceWatcher {
        busType: DBus.BusType.Session
        watchedService: store.service
        // It leaves when nothing is switched on. If something was, it fell: then it is started again.
        onRegisteredChanged: if (registered || store.awake()) retry.restart()
    }
    readonly property QtObject retry: Timer { interval: 900; onTriggered: if (store.watcher.registered || store.awake() || !store.heard) store.read(0) }
    readonly property QtObject soon: Timer { interval: 120; onTriggered: if (store.watcher.registered) store.read(1) }
    // One ear for each: a signal is told only to who asks for its path. What
    // has no function here would be complained about in the system's log.
    readonly property QtObject ears: Instantiator {
        model: store.alarms.concat(store.timers)
        delegate: DBus.SignalWatcher {
            required property string modelData
            busType: DBus.BusType.Session
            service: store.service
            path: store.things[modelData].path
            iface: "org.kde.kclock." + store.things[modelData].kind
            function dbusringingChanged() { store.soon.restart(); }
            function dbusenabledChanged() { store.soon.restart(); }
            function dbusrunningChanged() { store.soon.restart(); }
            function dbushoursChanged() { store.soon.restart(); }
            function dbusminutesChanged() { store.soon.restart(); }
            function dbusdaysOfWeekChanged() { store.soon.restart(); }
            function dbuslengthChanged() { store.soon.restart(); }
            function dbussnoozedLengthChanged() { store.soon.restart(); }
            function dbusnextRingTimeChanged() { store.soon.restart(); }
            function dbusnameChanged() {}
            function dbuslabelChanged() {}
            function dbusloopingChanged() {}
            function dbusaudioPathChanged() {}
            function dbusringDurationChanged() {}
            function dbussnoozeDurationChanged() {}
            function dbustimeCompletedChanged() {}
            function dbuscommandTimeoutChanged() {}
            function dbusrescheduleRequested() {}
        }
    }
    readonly property QtObject added: DBus.SignalWatcher {
        busType: DBus.BusType.Session
        service: store.service
        path: "/Alarms"
        iface: "org.kde.kclock.AlarmModel"
        function dbusalarmAdded(id) { store.soon.restart(); }
        function dbusalarmRemoved(id) { store.gone(id); }
        function dbusnextAlarm(at) {}
    }
    readonly property QtObject started: DBus.SignalWatcher {
        busType: DBus.BusType.Session
        service: store.service
        path: "/Timers"
        iface: "org.kde.kclock.TimerModel"
        function dbustimerAdded(id) { store.soon.restart(); }
        function dbustimerRemoved(id) { store.gone(id); }
        function dbusdefaultAudioLocationChanged(url) {}
    }
    function gone(name) {
        const id = String(name).replace(/[^0-9a-f]/g, "");
        if (!(id in things)) return;
        const rest = Object.assign({}, things);
        delete rest[id];
        turn++;     // what is being read still has it
        keep(rest);
        if (awake()) soon.restart(); else soon.stop();
    }

    // ── asking for something ────────────────────────────────────────────────
    /** One call after the other; the first that is refused ends it. */
    function run(calls, then) {
        const next = i => {
            if (i === calls.length) { if (then) then(true); return; }
            call(...calls[i], () => next(i + 1), () => { trouble = Words.t("The clock service refused that."); if (then) then(false); });
        };
        next(0);
    }
    function ask(calls, then) { trouble = ""; run(calls, then); }
    function quiet(v) { return v.ringing ? [[v.path, "org.kde.kclock." + v.kind, "dismiss", "", []]] : []; }
    function enable(v, on) { return [v.path, "org.freedesktop.DBus.Properties", "Set", "ssv", ["org.kde.kclock.Alarm", "enabled", new DBus.variant(on)]]; }

    /** days: bit 0 is Monday; 0 rings once. One that is there is switched on again, not doubled. */
    function addAlarm(hours, minutes, days, then) {
        const same = alarms.find(id => things[id].hours === hours && things[id].minutes === minutes && things[id].daysOfWeek === days);
        if (same && things[same].enabled) { trouble = ""; if (then) then(true); return; }
        ask(same ? [enable(things[same], true)] : [["/Alarms", "org.kde.kclock.AlarmModel", "addAlarm", "siiisii", ["", hours, minutes, days, "", 5, 5]]], then);
    }
    /** One that is over is started again, not doubled. */
    function addTimer(seconds, then) {
        const over = timers.find(id => { const v = things[id]; return v.length === seconds && !v.running && !v.looping && !v.label && !v.commandTimeout; });
        if (over) again(over, then);
        else ask([["/Timers", "org.kde.kclock.TimerModel", "addTimer", "isbsb", [seconds, "", false, "", true]]], then);
    }
    function again(id, then) { ask(quiet(things[id]).concat([[things[id].path, "org.kde.kclock.Timer", "toggleRunning", "", []]]), then); }
    function stop(id) { ask(quiet(things[id])); }
    function later(id) { ask([[things[id].path, "org.kde.kclock.Alarm", "snooze", "", []]]); }
    /** Switched off while it rings, the service would go on ringing. */
    function switchAlarm(id, on) { ask(quiet(things[id]).concat([enable(things[id], on)])); }
    function remove(id) {
        const v = things[id];
        ask(quiet(v).concat([["/" + v.kind + "s", "org.kde.kclock." + v.kind + "Model", "remove" + v.kind, "s", [Logic.braced(id)]]]), ok => { if (ok) gone(id); });
    }
}
