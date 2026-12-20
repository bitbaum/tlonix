// Behind the login: the same sky as on the desktop, for the same place, so
// the picture does not change when somebody logs in. Nothing is fetched here:
// nobody is logged in yet, so the weather is left out and the sky is clear.
// Where the place is not known, the night's ground alone.
import QtQuick
import "sky/contents/ui"

FocusScope {
    id: sceneBackground

    // What Breeze's own background takes; set by Main.qml, not used here.
    property var sceneBackgroundType
    property color sceneBackgroundColor
    property url sceneBackgroundImage

    Rectangle {
        anchors.fill: parent
        color: "#0b0d12"
    }
    Place { id: place }
    Sky {
        anchors.fill: parent
        readonly property bool given: @given@
        visible: given || place.known
        lat: given ? @latitude@ : place.latitude
        lon: given ? @longitude@ : place.longitude
        weather: false
    }
}
