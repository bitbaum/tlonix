// What plays, and a way to stop it without opening the computer.
import QtQuick
import org.kde.plasma.private.mpris as Mpris
import "words.js" as Words

Column {
    id: playing
    readonly property var player: players.currentPlayer
    readonly property bool there: player !== null && player.playbackStatus > Mpris.PlaybackStatus.Stopped && player.track.length > 0
    signal pressed()
    Brand { id: brand }
    Mpris.Mpris2Model { id: players }
    Text { anchors.right: parent.right; width: Math.min(implicitWidth, playing.width); elide: Text.ElideRight; textFormat: Text.PlainText; text: playing.there ? playing.player.track : ""; color: brand.ink; font.family: brand.serif; font.pixelSize: brand.px(23) }
    Text { anchors.right: parent.right; width: Math.min(implicitWidth, playing.width); elide: Text.ElideRight; visible: text.length > 0; textFormat: Text.PlainText; text: playing.there ? playing.player.artist : ""; color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(14) }
    Quiet {
        id: word
        anchors.right: parent.right
        anchors.rightMargin: -side
        light: brand.ink
        lit: brand.accent
        text: playing.there && playing.player.playbackStatus === Mpris.PlaybackStatus.Playing ? Words.t("Pause") : Words.t("Play")
        onClicked: { playing.player.PlayPause(); playing.pressed(); }
    }
}
