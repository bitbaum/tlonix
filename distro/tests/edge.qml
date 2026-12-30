// The line around the window with the keyboard has the desktop's accent, also
// when that changes while it is there. KWin is a stand-in with one window.
//   qml distro/tests/edge.qml -- <the folder Edge.qml is in>
import QtQuick
import org.kde.kirigami as Kirigami

Item {
    Component.onCompleted: {
        const c = Qt.createComponent("file://" + Qt.application.arguments[Qt.application.arguments.length - 1] + "/Edge.qml");
        const edge = c.createObject(null);
        if (!edge) {
            console.log("EDGE did not load: " + c.errorString());
            Qt.exit(1);
            return;
        }
        const line = edge.contentItem.children[0];
        const said = [];
        line.Kirigami.Theme.inherit = false;
        for (const accent of ["#e8c07a", "#b07d2b", "#3daee9"]) {
            line.Kirigami.Theme.highlightColor = accent;
            said.push(String(line.border.color) === accent);
        }
        console.log("EDGE " + said.join(" ") + " " + edge.visible);
        Qt.exit(0);
    }
}
