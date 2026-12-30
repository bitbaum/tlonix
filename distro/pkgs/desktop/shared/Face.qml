// The hour and the day, as both the locked screen and the login show them:
// large, in the serif, at the lower left, so the sky keeps the middle. They
// are a part of the screen they stand on: its height says how large, and on
// one that stands upright its width does.
import QtQuick

Column {
    id: face
    property var now: new Date()
    property real unit: 900
    property real wide: unit * 16 / 9
    // How tall it is, also while it is not shown.
    readonly property real tall: hours.implicitHeight + days.implicitHeight
    Brand { id: brand }
    spacing: 0

    // The hour and the day as this person's country writes them. The large
    // hour goes without its "AM": whoever looks up at night knows.
    function hour(t, place) {
        const how = place.timeFormat(Locale.ShortFormat);
        return t.toLocaleTimeString(place, how).replace(place.amText, "").replace(place.pmText, "").trim();
    }
    // The long date without its year ("Wednesday, December 23", "Mittwoch, 23. Dezember").
    function day(t, place) {
        const how = place.dateFormat(Locale.LongFormat);
        const short = how.replace(/(\s*'de')?[\s,.\/]*y+[년年]?(\s*'[^']*')?[.,]?\s*/, " ").trim();
        return t.toLocaleDateString(place, short || "dddd, d MMMM");
    }

    Timer {
        interval: 1000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: face.now = new Date()
    }
    Text {
        id: hours
        text: face.hour(face.now, Qt.locale())
        color: brand.ink
        font.family: brand.serif
        font.weight: Font.Light
        font.pixelSize: Math.round(Math.max(96, Math.min(face.unit * 0.17, face.wide * 0.19)))
        font.letterSpacing: -1
        font.features: ({ "lnum": 1 })
        // The serif's figures reach below the line; they are given the room.
        bottomPadding: font.pixelSize * 0.06
    }
    Text {
        id: days
        text: face.day(face.now, Qt.locale())
        color: Qt.alpha(brand.ink, 0.86)
        font.family: brand.serif
        font.italic: true
        font.pixelSize: Math.round(Math.max(brand.px(22), Math.min(face.unit * 0.032, face.wide * 0.036)))
    }
}
