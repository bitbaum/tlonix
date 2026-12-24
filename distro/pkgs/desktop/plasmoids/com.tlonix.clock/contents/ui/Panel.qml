// Behind the time: the hour and the sky over it, the month, and three words
// for the rest (alarms, cities, news), one of them open at a time.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.clock as PlasmaClock
import "clock.js" as Logic

Item {
    id: panel
    required property var bar
    readonly property date now: bar.now
    property int year: now.getFullYear()
    property int month: now.getMonth()
    property date chosen: now
    property string open: "alarms"

    Brand { id: brand }
    Layout.preferredWidth: 380
    Layout.minimumWidth: 380
    Layout.maximumWidth: 380
    Layout.preferredHeight: column.implicitHeight + 40
    Layout.minimumHeight: Layout.preferredHeight
    Layout.maximumHeight: Layout.preferredHeight

    function turn(by) { const d = new Date(year, month + by, 1); year = d.getFullYear(); month = d.getMonth(); }
    function today() { year = now.getFullYear(); month = now.getMonth(); chosen = now; }
    Connections {
        target: panel.bar
        function onExpandedChanged() { if (panel.bar.expanded) panel.today(); }
    }
    focus: true
    Keys.onLeftPressed: turn(-1)
    Keys.onRightPressed: turn(1)

    // What is left on a timer is counted here; the service is asked only when
    // something was changed, and every ten seconds while one runs.
    property real tick: Date.now()
    Timer {
        interval: 1000
        repeat: true
        running: panel.bar.expanded && panel.bar.timers.length > 0
        onTriggered: { panel.tick = Date.now(); if (Math.round(panel.tick / 1000) % 10 === 0) panel.bar.refresh(); }
    }

    component Head: Text { color: brand.inkFaint; font.family: brand.sans; font.pixelSize: 11 }
    component Say: Text { color: brand.inkSoft; font.family: brand.sans; font.pixelSize: 13; textFormat: Text.PlainText; elide: Text.ElideRight }
    component Rule: Rectangle { width: parent.width; height: 1; color: brand.line }

    Column {
        id: column
        x: 20; y: 20
        width: parent.width - 40
        spacing: 16

        // ── the hour, and the weather here ──
        Item {
            width: parent.width
            height: hour.height + day.height
            Text {
                id: hour
                text: panel.now.toLocaleTimeString(Qt.locale(), Locale.ShortFormat)
                color: brand.ink
                font.family: brand.serif
                font.pixelSize: 54
                font.features: ({ "lnum": 1, "tnum": 1 })
                lineHeight: 0.9
            }
            Say { id: day; anchors.top: hour.bottom; text: panel.now.toLocaleDateString(Qt.locale(), Locale.LongFormat); width: parent.width }
            Row {
                anchors { right: parent.right; verticalCenter: hour.verticalCenter }
                visible: panel.bar.weather !== null
                spacing: 10
                Kirigami.Icon { width: 40; height: 40; source: panel.bar.weather ? Logic.icon(panel.bar.weather.code, panel.bar.weather.day) : "" }
                Column {
                    anchors.verticalCenter: parent.verticalCenter
                    Text { text: panel.bar.weather ? panel.bar.weather.temp + "°" : ""; color: brand.ink; font.family: brand.sans; font.pixelSize: 22 }
                    Head { text: panel.bar.weather ? Logic.sky(panel.bar.weather.code)[0] : "" }
                }
            }
        }
        Row {
            width: parent.width
            visible: panel.bar.weather !== null
            Repeater {
                model: panel.bar.weather ? panel.bar.weather.days : []
                Column {
                    id: ahead
                    required property var modelData
                    required property int index
                    width: column.width / 5
                    spacing: 3
                    Accessible.role: Accessible.StaticText
                    Accessible.name: name.text + ": " + Logic.sky(modelData.code)[0] + ", " + modelData.high + " to " + modelData.low + " degrees"
                    Head { id: name; anchors.horizontalCenter: parent.horizontalCenter; text: ahead.index === 0 ? "Today" : ahead.modelData.date.toLocaleDateString(Qt.locale(), "ddd") }
                    Kirigami.Icon { anchors.horizontalCenter: parent.horizontalCenter; width: 24; height: 24; source: Logic.icon(ahead.modelData.code, true) }
                    Row {
                        anchors.horizontalCenter: parent.horizontalCenter
                        spacing: 5
                        Text { text: ahead.modelData.high + "°"; color: brand.ink; font.family: brand.sans; font.pixelSize: 12 }
                        Text { text: ahead.modelData.low + "°"; color: brand.inkFaint; font.family: brand.sans; font.pixelSize: 12 }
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
                text: !panel.bar.place ? "No place is known here, so no weather." : !panel.bar.wantsWeather ? "The weather is off; nothing is asked." : panel.bar.weatherSays || "Open-Meteo, for your area (about 10 km)"
            }
            Word { id: flip; anchors.right: parent.right; visible: panel.bar.place !== null; font.pixelSize: 11; text: panel.bar.wantsWeather ? "Turn off" : "Turn on"; says: text + " the weather"; onPressed: panel.bar.setWeather(!panel.bar.wantsWeather) }
        }
        Rule {}

        // ── the month ──
        Item {
            width: parent.width
            height: 26
            Text {
                anchors.verticalCenter: parent.verticalCenter
                text: new Date(panel.year, panel.month, 1).toLocaleDateString(Qt.locale(), "MMMM yyyy")
                color: brand.ink
                font.family: brand.serif
                font.pixelSize: 22
                font.features: ({ "lnum": 1 })
            }
            Row {
                anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                spacing: 20
                Word { text: "‹"; font.pixelSize: 18; says: "The month before"; onPressed: panel.turn(-1) }
                Word { anchors.verticalCenter: parent.verticalCenter; text: "Today"; onPressed: panel.today() }
                Word { text: "›"; font.pixelSize: 18; says: "The month after"; onPressed: panel.turn(1) }
            }
        }
        Grid {
            id: grid
            width: parent.width
            columns: 7
            readonly property int first: Qt.locale().firstDayOfWeek % 7
            readonly property real side: width / 7
            Repeater {
                model: 7
                Head { required property int index; width: grid.side; height: 22; horizontalAlignment: Text.AlignHCenter; text: Qt.locale().dayName((grid.first + index) % 7, Locale.ShortFormat) }
            }
            Repeater {
                model: Logic.month(panel.year, panel.month, grid.first)
                MouseArea {
                    id: cell
                    required property date modelData
                    readonly property bool isToday: Logic.sameDay(modelData, panel.now)
                    readonly property bool isChosen: Logic.sameDay(modelData, panel.chosen)
                    width: grid.side
                    height: 32
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    Accessible.role: Accessible.Button
                    Accessible.name: modelData.toLocaleDateString(Qt.locale(), Locale.LongFormat)
                    onClicked: panel.chosen = modelData
                    Rectangle {
                        anchors.centerIn: parent
                        width: 30; height: 30; radius: 15
                        color: cell.isToday ? brand.accent : cell.containsMouse ? brand.touch : "transparent"
                        border.width: cell.isChosen && !cell.isToday ? 1 : 0
                        border.color: brand.accent
                    }
                    Text {
                        anchors.centerIn: parent
                        text: cell.modelData.getDate()
                        color: cell.isToday ? brand.ground : cell.modelData.getMonth() === panel.month ? brand.ink : brand.inkFaint
                        font.family: brand.sans
                        font.pixelSize: 13
                    }
                }
            }
        }
        Head {
            readonly property int away: Math.round((new Date(panel.chosen.getFullYear(), panel.chosen.getMonth(), panel.chosen.getDate(), 12) - new Date(panel.now.getFullYear(), panel.now.getMonth(), panel.now.getDate(), 12)) / 86400000)
            text: (away ? panel.chosen.toLocaleDateString(Qt.locale(), Locale.LongFormat) + ", " + (away === 1 ? "tomorrow" : away === -1 ? "yesterday" : away > 0 ? "in " + away + " days" : -away + " days ago") + ". " : "") + "Week " + Logic.week(panel.chosen)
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
            Say { visible: !panel.bar.canRing; text: "The clock app is not on this computer."; }
            Say { visible: text.length > 0; text: panel.bar.trouble; color: brand.warn }
            Repeater {
                model: panel.bar.timers
                Item {
                    id: timer
                    required property var modelData
                    readonly property real remains: Logic.remains(modelData, Math.max(panel.tick, modelData.seen))
                    width: column.width
                    height: 20
                    Text { text: timer.modelData.ringing ? "Done" : Logic.left(timer.remains); color: brand.accent; font.family: brand.sans; font.pixelSize: 15; font.features: ({ "tnum": 1 }) }
                    Head { x: 80; anchors.verticalCenter: parent.verticalCenter; text: "Timer, " + Math.round(timer.modelData.length / 60) + " min" }
                    Row {
                        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                        spacing: 18
                        Word { visible: !timer.modelData.ringing; text: timer.modelData.running ? "Pause" : "Go on"; says: text + ": this timer"; onPressed: panel.bar.tell(Logic.pauseTimer(timer.modelData.path)) }
                        Word { text: "Remove"; says: "Remove this timer"; onPressed: panel.bar.tell(Logic.remove(timer.modelData.path)) }
                    }
                }
            }
            Repeater {
                model: panel.bar.alarms
                Item {
                    id: alarm
                    required property var modelData
                    width: column.width
                    height: 20
                    Text { text: new Date(2000, 0, 1, alarm.modelData.hours, alarm.modelData.minutes).toLocaleTimeString(Qt.locale(), Locale.ShortFormat); color: alarm.modelData.enabled ? brand.ink : brand.inkFaint; font.family: brand.sans; font.pixelSize: 15; font.features: ({ "tnum": 1 }) }
                    Head { x: 80; anchors.verticalCenter: parent.verticalCenter; text: Logic.repeats(alarm.modelData.daysOfWeek) }
                    Row {
                        anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                        spacing: 18
                        Word { text: alarm.modelData.enabled ? "On" : "Off"; on: alarm.modelData.enabled; says: "Alarm " + (alarm.modelData.enabled ? "on: turn it off" : "off: turn it on"); onPressed: panel.bar.tell(Logic.setAlarm(alarm.modelData.path, !alarm.modelData.enabled)) }
                        Word { text: "Remove"; says: "Remove this alarm"; onPressed: panel.bar.tell(Logic.remove(alarm.modelData.path)) }
                    }
                }
            }
            Row {
                visible: panel.bar.canRing
                spacing: 16
                Say { text: "Timer"; width: 48 }
                Repeater {
                    model: [5, 10, 25, 60]
                    Word { required property int modelData; anchors.verticalCenter: parent.verticalCenter; text: modelData + " min"; says: "Start a timer of " + modelData + " minutes"; onPressed: panel.bar.tell(Logic.addTimer(modelData)) }
                }
            }
            Row {
                id: setting
                visible: panel.bar.canRing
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
                    const m = /^\s*(\d{1,2})(?:[:.h ]?(\d{2}))?\s*(am|pm)?\s*$/i.exec(at.text);
                    let h = m ? Number(m[1]) : 99;
                    const min = m && m[2] ? Number(m[2]) : 0;
                    if (m && m[3]) h = h > 12 || h < 1 ? 99 : h % 12 + (/pm/i.test(m[3]) ? 12 : 0);
                    if (h > 23 || min > 59) { bad = true; return; }
                    panel.bar.tell(Logic.addAlarm(h, min, days));
                    at.text = "";
                }
                Repeater {
                    model: [[0, "Once"], [31, "Weekdays"], [127, "Daily"]]
                    Word { required property var modelData; anchors.verticalCenter: parent.verticalCenter; text: modelData[1]; on: setting.days === modelData[0]; font.underline: on; onPressed: setting.days = modelData[0] }
                }
                Word { anchors.verticalCenter: parent.verticalCenter; text: "Set"; says: "Set the alarm"; onPressed: setting.set() }
            }
            Word { visible: panel.bar.canRing; text: "Open the clock app"; onPressed: panel.bar.openApp() }
        }

        Column {
            width: parent.width
            visible: panel.open === "cities"
            spacing: 12
            Repeater {
                model: panel.bar.cities
                Item {
                    id: city
                    required property string modelData
                    width: column.width
                    height: 20
                    PlasmaClock.Clock { id: there; timeZone: city.modelData }
                    Say { width: 130; text: city.modelData.split("/").pop().replace(/_/g, " ") }
                    Text { x: 140; text: there.dateTime.toLocaleTimeString(Qt.locale(), Locale.ShortFormat); color: brand.ink; font.family: brand.sans; font.pixelSize: 15; font.features: ({ "tnum": 1 }) }
                    Head { x: 206; anchors.verticalCenter: parent.verticalCenter; text: there.timeZoneOffset }
                    Word { anchors { right: parent.right; verticalCenter: parent.verticalCenter } text: "Remove"; says: "Remove " + city.modelData; onPressed: panel.bar.dropCity(city.modelData) }
                }
            }
            Line { id: seek; width: parent.width; visible: panel.bar.cities.length < 6; asks: "A city, like Tokyo or Lisbon"; onEntered: { const hits = panel.bar.findCities(text); if (hits.length) { panel.bar.addCity(hits[0]); text = ""; } } }
            Flow {
                width: parent.width
                spacing: 18
                Repeater {
                    model: panel.bar.findCities(seek.text)
                    Word { required property string modelData; text: modelData.split("/").pop().replace(/_/g, " "); onPressed: { panel.bar.addCity(modelData); seek.text = ""; } }
                }
            }
        }

        Column {
            width: parent.width
            visible: panel.open === "news"
            spacing: 10
            Say { visible: panel.bar.sources.length === 0; width: parent.width; wrapMode: Text.Wrap; elide: Text.ElideNone; text: "No news here unless you want some. Add the feed (RSS or Atom) of a paper or a blog you trust; it is read only while this is open." }
            Repeater {
                model: panel.bar.news.slice(0, 8)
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
                asks: "Address of a feed"
                property bool bad: false
                border.color: bad ? brand.warn : brand.line
                onTextChanged: bad = false
                onEntered: words => { if (panel.bar.addSource(words)) text = ""; else bad = true; }
            }
            Flow {
                width: parent.width
                spacing: 18
                Repeater {
                    model: panel.bar.sources
                    Word { required property string modelData; text: Logic.host(modelData) + "  ×"; says: "Remove " + Logic.host(modelData); onPressed: panel.bar.dropSource(modelData) }
                }
            }
        }
    }
}
