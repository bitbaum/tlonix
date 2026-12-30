// The coding helpers at work on this computer, as `tlonix agents running` says:
// for the clock's panel and the locked screen. It asks only while `asking`.
import QtQuick
import org.kde.plasma.plasma5support as P5Support

Item {
    id: helpers
    visible: false
    property bool asking: false
    property int every: 15000
    // { agent, folder, session, since, does: "works" | "waits" | "", then }
    property var rows: []
    readonly property int waits: rows.filter(r => r.does === "waits").length
    readonly property int others: rows.length - waits
    signal heard()

    function name(row) { return String(row.folder).split("/").pop() || "/"; }

    P5Support.DataSource {
        engine: "executable"
        interval: helpers.every
        connectedSources: helpers.asking ? ["tlonix agents running --json"] : []
        onNewData: (source, data) => {
            let rows = [];
            try { rows = JSON.parse(data.stdout).running; } catch (e) { } // (no such command here: no helpers to speak of)
            helpers.rows = Array.isArray(rows) ? rows.slice().sort((a, b) => (b.does === "waits") - (a.does === "waits")) : [];
            helpers.heard();
        }
    }
}
