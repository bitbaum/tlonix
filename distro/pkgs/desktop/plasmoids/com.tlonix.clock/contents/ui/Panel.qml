// Behind the time: the hour and the sky over it, the month, and three words
// for the rest (alarms, cities, news), one of them open at a time.
import QtQuick
import QtQuick.Controls as Controls
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.clock as PlasmaClock
import "clock.js" as Logic
import "shared"

FocusScope {
    id: panel
    required property var bar
    readonly property date now: bar.now
    readonly property var alarms: Shared.alarms
    readonly property var weather: Shared.weather
    readonly property bool old: { now; return Date.now() - Shared.weatherAt > 3600000; }
    property string open: "alarms"
    // A low screen: the same things, closer together. Lower still, it scrolls.
    readonly property bool tight: bar.room < 780

    Brand { id: brand }
    Layout.preferredWidth: 380
    Layout.minimumWidth: 380
    Layout.maximumWidth: 380
    Layout.preferredHeight: Math.min(column.implicitHeight + 40, bar.room)
    Layout.minimumHeight: Layout.preferredHeight
    Layout.maximumHeight: Layout.preferredHeight

    // Everything here is light on dark; under a light style it brings its own
    // ground. (Asked of the panel: what is inside it hears of the style late.)
    readonly property color under: Kirigami.Theme.backgroundColor
    Rectangle {
        anchors.fill: parent
        anchors.margins: -8
        radius: brand.radius
        color: brand.surface
        visible: panel.under.hslLightness > 0.5
    }

    focus: true
    function fresh() { month.today(); page.contentY = 0; month.forceActiveFocus(); }
    Component.onCompleted: fresh()
    Connections {
        target: panel.bar
        function onExpandedChanged() { if (panel.bar.expanded) panel.fresh(); }
    }
    // What has the keyboard is in sight.
    readonly property Item held: Window.activeFocusItem
    onHeldChanged: {
        let i = held;
        while (i && i !== column) i = i.parent;
        if (!i || page.contentHeight <= page.height) return;
        const y = held.mapToItem(column, 0, 0).y + column.y;
        if (y < page.contentY + 12) page.contentY = Math.max(0, y - 20);
        else if (y + held.height > page.contentY + page.height - 12) page.contentY = Math.min(page.contentHeight - page.height, y + held.height - page.height + 20);
    }

    // What is left on a timer is counted here; the service says when it is over.
    property real tick: Date.now()
    Timer {
        interval: 1000
        repeat: true
        triggeredOnStart: true
        running: panel.bar.expanded && panel.alarms.timers.some(id => panel.alarms.things[id].running)
        onTriggered: panel.tick = Date.now()
    }

    component Head: Text { color: brand.inkFaint; font.family: brand.sans; font.pixelSize: 11 }
    component Say: Text { color: brand.inkSoft; font.family: brand.sans; font.pixelSize: 13; textFormat: Text.PlainText; elide: Text.ElideRight }
    component Rule: Rectangle { width: parent.width; height: 1; color: brand.line }

    Flickable {
        id: page
        anchors.fill: parent
        contentHeight: column.implicitHeight + 40
        boundsBehavior: Flickable.StopAtBounds
        clip: contentHeight > height
        Controls.ScrollBar.vertical: Controls.ScrollBar { id: side; width: 5; background: null; policy: Controls.ScrollBar.AsNeeded
            contentItem: Rectangle { radius: 3; color: brand.lineStrong; opacity: side.active || side.hovered ? 1 : 0.35; visible: side.size < 1 }
        }

    Column {
        id: column
        x: 20; y: 20
        width: page.width - 40
        spacing: panel.tight ? 11 : 16

        // ── what rings, before all else ──
        Repeater {
            model: panel.alarms.alarms.concat(panel.alarms.timers).filter(id => panel.alarms.things[id].ringing)
            Item {
                id: ring
                required property string modelData
                readonly property var it: panel.alarms.things[modelData] || ({})
                width: column.width
                height: 34
                Text {
                    text: ring.it.kind === "Alarm" ? Shared.time(new Date(2000, 0, 1, ring.it.hours, ring.it.minutes)) : Logic.long(ring.it.length || 0) + " are up"
                    color: brand.accent
                    font.family: brand.serif
                    font.pixelSize: 28
                    font.features: ({ "lnum": 1 })
                }
                Row {
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    spacing: 20
                    Word { visible: ring.it.kind === "Alarm"; font.pixelSize: 13; text: "5 more minutes"; onPressed: panel.alarms.later(ring.modelData) }
                    Word { font.pixelSize: 13; on: true; font.underline: true; text: "Stop"; onPressed: panel.alarms.stop(ring.modelData) }
                }
            }
        }

        // ── the hour, and the weather here ──
        Item {
            width: parent.width
            height: hour.height + day.height
            Text {
                id: hour
                text: Shared.time(panel.now)
                color: brand.ink
                font.family: brand.serif
                font.pixelSize: panel.tight ? 42 : 54
                font.features: ({ "lnum": 1, "tnum": 1 })
                lineHeight: 0.9
            }
            Say { id: day; anchors.top: hour.bottom; text: panel.now.toLocaleDateString(Qt.locale(), Locale.LongFormat); width: parent.width }
            Row {
                anchors { right: parent.right; verticalCenter: hour.verticalCenter }
                visible: panel.weather !== null && !panel.old
                spacing: 10
                Kirigami.Icon { width: 40; height: 40; source: panel.weather ? Logic.icon(panel.weather.code, panel.weather.day) : "" }
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    Row {
                        Text { text: panel.weather ? Logic.degrees(panel.weather.temp, Shared.fahrenheit) + "°" : ""; color: brand.ink; font.family: brand.sans; font.pixelSize: 22 }
                        Word { y: 3; font.pixelSize: 12; text: Shared.fahrenheit ? "F" : "C"; says: Shared.fahrenheit ? "Show degrees Celsius" : "Show degrees Fahrenheit"; onPressed: Shared.set("units", Shared.fahrenheit ? "c" : "f") }
                    }
                    Head { text: panel.weather ? Logic.sky(panel.weather.code)[0] : "" }
                }
            }
        }
        // Its room is kept while the answer is on its way: nothing jumps under a hand.
        Row {
            width: parent.width
            height: 59
            visible: panel.weather !== null || (Shared.wantsWeather && Shared.place !== null && !Shared.weatherSays)
            Repeater {
                model: panel.weather ? panel.weather.days.filter(d => Logic.away(panel.now, d.date) >= 0) : []
                Column {
                    id: ahead
                    required property var modelData
                    readonly property string high: Logic.degrees(modelData.high, Shared.fahrenheit) + "°"
                    readonly property string low: Logic.degrees(modelData.low, Shared.fahrenheit) + "°"
                    width: column.width / 5
                    spacing: 3
                    Accessible.role: Accessible.StaticText
                    Accessible.name: name.text + ": " + Logic.sky(modelData.code)[0] + ", " + high + " to " + low
                    Head { id: name; anchors.horizontalCenter: parent.horizontalCenter; text: Logic.sameDay(ahead.modelData.date, panel.now) ? "Today" : ahead.modelData.date.toLocaleDateString(Qt.locale(), "ddd") }
                    Kirigami.Icon { anchors.horizontalCenter: parent.horizontalCenter; width: 24; height: 24; source: Logic.icon(ahead.modelData.code, true) }
                    Row {
                        anchors.horizontalCenter: parent.horizontalCenter
                        spacing: 5
                        Text { text: ahead.high; color: brand.ink; font.family: brand.sans; font.pixelSize: 12 }
                        Text { text: ahead.low; color: brand.inkFaint; font.family: brand.sans; font.pixelSize: 12 }
                    }
                }
            }
        }
        Item {
            width: parent.width
            height: 14
            Head {
                anchors { left: parent.left; right: flip.left; rightMargin: 10 }
                elide: Text.ElideRight
                text: !Shared.place ? "No place is known here, so no weather." : !Shared.wantsWeather ? "The weather is off; nothing is asked." : Shared.weatherSays || "Open-Meteo, for " + Shared.placeName + (panel.weather && panel.old ? ", from " + Shared.time(new Date(Shared.weatherAt)) : "")
            }
            Word { id: flip; anchors.right: parent.right; visible: Shared.place !== null; font.pixelSize: 11; text: Shared.wantsWeather ? "Turn off" : "Turn on"; says: text + " the weather"; onPressed: Shared.set("weather", !Shared.wantsWeather) }
        }
        Rule {}

        // ── the month ──
        Item {
            width: parent.width
            height: 26
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: Qt.locale().standaloneMonthName(month.month, Locale.LongFormat) + " " + month.year
                color: brand.ink
                font.family: brand.serif
                font.pixelSize: 22
                font.features: ({ "lnum": 1 })
            }
            Row {
                anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                spacing: 20
                Word { text: "‹"; font.pixelSize: 18; says: "The month before"; onPressed: month.turn(-1) }
                Word { anchors.verticalCenter: parent.verticalCenter; text: "Today"; onPressed: month.today() }
                Word { text: "›"; font.pixelSize: 18; says: "The month after"; onPressed: month.turn(1) }
            }
        }
        Month { id: month; width: parent.width; now: panel.now; first: Shared.first; cellHeight: panel.tight ? 26 : 32 }
        Head {
            readonly property int days: Logic.away(panel.now, month.chosen)
            text: (days ? month.chosen.toLocaleDateString(Qt.locale(), Locale.LongFormat) + ", " + Logic.awayWords(days) + ". " : "") + "Week " + Logic.week(month.chosen)
        }
        Rule {}

        // ── alarms, cities, news ──
        Row {
            spacing: 22
            Repeater {
                model: [["alarms", "Alarms and timers"], ["cities", "Other cities"], ["news", "News"]]
                Word {
                    required property var modelData
                    text: modelData[1]
                    on: panel.open === modelData[0]
                    font.underline: on
                    onPressed: panel.open = modelData[0]
                }
            }
        }

        Column {
            width: parent.width
            visible: panel.open === "alarms"
            spacing: 12
            Say { visible: !panel.alarms.there; text: "The clock app is not on this computer." }
            Say { visible: text.length > 0; text: panel.alarms.trouble; color: brand.warn }
            Repeater {
                model: panel.alarms.timers
                Item {
                    id: timer
                    required property string modelData
                    readonly property var it: panel.alarms.things[modelData] || ({})
                    visible: !it.ringing
                    width: column.width
                    height: 20
                    Text { text: timer.it.running ? Logic.left(Logic.remains(timer.it, Math.max(panel.tick, timer.it.seen))) : "Over"; color: timer.it.running ? brand.accent : brand.inkFaint; font.family: brand.sans; font.pixelSize: 15; font.features: ({ "tnum": 1 }) }
                    Head { x: 80; anchors.verticalCenter: parent.verticalCenter; text: "Timer, " + Logic.long(timer.it.length || 0) }
                    Row {
                        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                        spacing: 18
                        Word { visible: !timer.it.running; text: "Start"; says: "Start this timer again"; onPressed: panel.alarms.again(timer.modelData) }
                        Word { text: "Remove"; says: "Remove this timer"; onPressed: panel.alarms.remove(timer.modelData) }
                    }
                }
            }
            Repeater {
                model: panel.alarms.alarms
                Item {
                    id: alarm
                    required property string modelData
                    readonly property var it: panel.alarms.things[modelData] || ({})
                    visible: !it.ringing
                    width: column.width
                    height: 20
                    Text { text: Shared.time(new Date(2000, 0, 1, alarm.it.hours || 0, alarm.it.minutes || 0)); color: alarm.it.enabled ? brand.ink : brand.inkFaint; font.family: brand.sans; font.pixelSize: 15; font.features: ({ "tnum": 1 }) }
                    Head { x: 80; anchors.verticalCenter: parent.verticalCenter; text: alarm.it.snoozedLength ? "Again at " + Shared.time(new Date(alarm.it.nextRingTime * 1000)) : Logic.repeats(alarm.it, panel.now) }
                    Row {
                        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                        spacing: 18
                        Word { text: alarm.it.enabled ? "On" : "Off"; on: !!alarm.it.enabled; says: "Alarm " + (alarm.it.enabled ? "on: turn it off" : "off: turn it on"); onPressed: panel.alarms.switchAlarm(alarm.modelData, !alarm.it.enabled) }
                        Word { text: "Remove"; says: "Remove this alarm"; onPressed: panel.alarms.remove(alarm.modelData) }
                    }
                }
            }
            Row {
                visible: panel.alarms.there
                spacing: 16
                Say { text: "Timer"; width: 48 }
                Repeater {
                    model: [5, 10, 25, 60]
                    Word { required property int modelData; anchors.verticalCenter: parent.verticalCenter; text: modelData + " min"; says: "Start a timer of " + modelData + " minutes"; onPressed: panel.alarms.addTimer(modelData * 60) }
                }
            }
            Row {
                id: setting
                visible: panel.alarms.there
                spacing: 12
                property int days: 0
                property bool bad: false
                Say { anchors.verticalCenter: parent.verticalCenter; text: "Alarm"; width: 48 }
                Line {
                    id: at
                    width: 92
                    asks: "7:30"
                    onEntered: setting.set()
                    border.color: setting.bad ? brand.warn : brand.line
                    onTextChanged: setting.bad = false
                }
                function set() {
                    const t = Logic.hour(at.text);
                    if (t) panel.alarms.addAlarm(t[0], t[1], days, ok => { if (ok) at.text = ""; });
                    else bad = true;
                }
                Repeater {
                    model: [[0, "Once"], [31, "Weekdays"], [127, "Daily"]]
                    Word { required property var modelData; anchors.verticalCenter: parent.verticalCenter; text: modelData[1]; on: setting.days === modelData[0]; font.underline: on; onPressed: setting.days = modelData[0] }
                }
                Word { anchors.verticalCenter: parent.verticalCenter; text: "Set"; says: "Set the alarm"; onPressed: setting.set() }
            }
            Word { visible: panel.alarms.there; text: "Open the clock app"; onPressed: panel.bar.openApp() }
        }

        Column {
            width: parent.width
            visible: panel.open === "cities"
            spacing: 12
            Repeater {
                model: Shared.cities
                Item {
                    id: city
                    required property string modelData
                    readonly property int days: Logic.away(panel.now, there.dateTime)
                    width: column.width
                    height: 20
                    PlasmaClock.Clock { id: there; timeZone: Logic.zoneOf(city.modelData) }
                    Say { width: 120; text: Logic.cityOf(city.modelData) }
                    Row {
                        x: 130
                        spacing: 10
                        Text { text: Shared.time(there.dateTime); color: brand.ink; font.family: brand.sans; font.pixelSize: 15; font.features: ({ "tnum": 1 }) }
                        Head { anchors.verticalCenter: parent.verticalCenter; text: city.days ? Logic.awayWords(city.days) : there.timeZoneOffset }
                    }
                    Word { anchors { right: parent.right; verticalCenter: parent.verticalCenter } text: "Remove"; says: "Remove " + Logic.cityOf(city.modelData); onPressed: Shared.dropCity(city.modelData) }
                }
            }
            Line { id: seek; readonly property var hits: Shared.findCities(text); width: parent.width; visible: Shared.cities.length < 6; asks: "A city, like Tokyo or Lisbon"; onEntered: if (hits.length) { Shared.addCity(hits[0]); text = ""; } }
            Say { visible: seek.visible && seek.text.trim().length > 2 && seek.hits.length === 0; text: "No such city here. Try a larger one near it."; font.pixelSize: 12 }
            Flow {
                width: parent.width
                spacing: 18
                Repeater {
                    model: seek.hits
                    Word { required property string modelData; text: Logic.cityOf(modelData); onPressed: { Shared.addCity(modelData); seek.text = ""; } }
                }
            }
        }

        Column {
            width: parent.width
            visible: panel.open === "news"
            spacing: 10
            Say { visible: Shared.sources.length === 0; width: parent.width; wrapMode: Text.Wrap; elide: Text.ElideNone; text: "No news here unless you want some. Name a paper or a blog you trust; it is read only when you open the clock." }
            Repeater {
                model: Shared.news
                Column {
                    id: item
                    required property var modelData
                    width: column.width
                    Word { width: parent.width; elide: Text.ElideRight; font.pixelSize: 13; on: true; text: item.modelData.words; onPressed: { Qt.openUrlExternally(item.modelData.at); panel.bar.expanded = false; } }
                    Head { text: item.modelData.from }
                }
            }
            Line {
                id: feed
                width: parent.width
                asks: "Its address, like example.org"
                property string wrong: ""
                border.color: wrong && !busy ? brand.warn : brand.line
                property bool busy: false
                onTextChanged: wrong = ""
                onEntered: words => {
                    if (busy || !words.trim()) return;
                    busy = true;
                    Shared.addSource(words, what => { busy = false; if (what) wrong = what; else text = ""; });
                }
            }
            Say { visible: text.length > 0; width: parent.width; wrapMode: Text.Wrap; elide: Text.ElideNone; font.pixelSize: 12; color: feed.busy ? brand.inkSoft : brand.warn; text: feed.busy ? "Asking there …" : feed.wrong || Shared.newsSays }
            Flow {
                width: parent.width
                spacing: 18
                Repeater {
                    model: Shared.sources
                    Word { required property string modelData; text: Logic.host(modelData) + "  ×"; says: "Remove " + Logic.host(modelData); onPressed: Shared.dropSource(modelData) }
                }
            }
        }
    }
    }
}
