// Which World is today's, as the wallpaper works it out: its own copy of the
// rule (today.js) on its own list of Worlds (registry.js), run by the engine
// that runs them on the desktop. One line: the World of each of the days
// asked for, in order. The check compares it with the website's own rule.
//
//   qml --apptype core today-check.qml -- <first day> <days>      (days since 1970-01-01, UTC)
import QtQml
import "contents/ui/today.js" as Today
import "contents/ui/registry.js" as Registry

QtObject {
    property Timer start: Timer {
        interval: 0; running: true
        onTriggered: {
            const args = Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1);
            const first = Number(args[0]), days = Number(args[1]), out = [];
            for (let day = first; day < first + days; day++)
                out.push(Today.worldOfDay(new Date(day * 86400000 + 43200000), Registry.REGISTRY.worlds).id);
            console.log(out.join(" "));
            Qt.exit(out.length === days && days > 0 ? 0 : 1);
        }
    }
}
