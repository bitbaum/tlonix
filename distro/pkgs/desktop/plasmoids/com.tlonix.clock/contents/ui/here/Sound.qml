// How loud: the loudspeaker in use.
import QtQuick
import org.kde.plasma.private.volume as Volume

Item {
    readonly property var sink: Volume.PreferredDevice.sink
    readonly property bool there: !!sink && sink.volumeWritable
    readonly property bool muted: there && sink.muted
    readonly property real at: there ? sink.volume / full : 0
    readonly property real full: 65536 // PulseAudio's own full
    function set(part) { if (there) { sink.volume = Math.round(part * full); if (part > 0) sink.muted = false; } }
    // (Without a list of them nobody asks the sound service which there are.)
    Volume.SinkModel { }
}
