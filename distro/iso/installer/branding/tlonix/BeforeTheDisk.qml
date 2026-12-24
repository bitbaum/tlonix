// The page before the disk page, which is Calamares's own and offers more than
// anybody has tried: what is known, in three sentences. `locked` is set by
// BeforeTheDiskLocked.qml, which is shown instead when a disk locked with
// BitLocker was seen (../../default.nix looks, as the installer starts).
import QtQuick 2.15
import io.calamares.core 1.0

Rectangle {
    id: page

    property bool locked: false
    // Set by Calamares when the page is opened: the words are looked up then,
    // in the language chosen on the first page.
    property bool activatedInCalamares: false

    color: "#0b0d12"

    component Words: Text {
        width: parent.width
        wrapMode: Text.WordWrap
        color: "#ece8df"
        font.pixelSize: 16
        lineHeight: 1.35
    }

    Flickable {
        anchors.fill: parent
        anchors.margins: 24
        contentHeight: column.height
        clip: true

        Column {
            id: column
            width: Math.min(parent.width, 640)
            spacing: 18

            // The one thing to stop for comes first.
            Rectangle {
                visible: page.locked
                width: parent.width
                height: warning.height + 32
                color: "#151922"
                border.color: "#e8c07a"
                radius: 6

                Words {
                    id: warning
                    x: 16; y: 16
                    width: parent.width - 32
                    text: page.activatedInCalamares ? qsTr("A disk here is locked with BitLocker, so Windows is probably on it. Tlonix cannot be put beside it. To keep what is on that disk, stop here: \"Erase disk\" deletes it.") : ""
                }
            }

            Words {
                text: page.activatedInCalamares ? qsTr("On the next page, choose \"Erase disk\". It gives Tlonix the whole disk and deletes everything on it, and it is the only way that has been tried.") : ""
            }

            Words {
                color: "#a4a4ae"
                text: page.activatedInCalamares ? qsTr("The other choices there (beside another system, in place of a partition, by hand) are the installer's own. Nobody has tried them with Tlonix. Do not use them on a disk you need.") : ""
            }

            Words {
                color: "#a4a4ae"
                visible: page.activatedInCalamares && !!Global.value("autoLoginUser")
                text: page.activatedInCalamares ? qsTr("You asked to be logged in automatically. That happens only if the disk is encrypted: then its passphrase is asked at the start, and nothing else. Without encryption, your password is asked.") : ""
            }
        }
    }
}
