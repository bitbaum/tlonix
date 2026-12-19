// Is there a graphics card that can draw? Linux lists each one as
// /sys/class/drm/renderD<number>. A computer that shows none (most virtual
// machines) draws everything with its processor, and there a moving World
// would cost more than a wallpaper may. Kept in a file of its own because
// the module below is a separate package on some systems: if it is missing,
// this simply does not load and the wallpaper measures instead (Sky.qml).
import QtQml
import Qt.labs.folderlistmodel

FolderListModel {
    folder: "file:///sys/class/drm"
    showDirs: true
    showFiles: true
    readonly property bool known: status === FolderListModel.Ready
    readonly property bool found: {
        for (let i = 0; i < count; i++) if (/^renderD[0-9]+$/.test(get(i, "fileName"))) return true;
        return false;
    }
}
