// Behind the time: the hour and the sky over it, today (Today.qml), how loud
// and how bright (Switches.qml), and words for the rest (the month, the
// weather, alarms, cities, news), one of them open at a time.
import QtQuick
import QtQuick.Controls as Controls
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.clock as PlasmaClock
import "clock.js" as Logic
import "shared"
import "words.js" as Words

FocusScope {
    id: panel
    required property var bar
    readonly property date now: bar.now
    readonly property var alarms: Shared.alarms
    readonly property var weather: Shared.weather
    readonly property bool old: { now; return Date.now() - Shared.weatherAt > 3600000; }
    property string open: "month"
    // (Plasma's own edge around it takes a little.)
    readonly property real high: bar.room.height - 32
    readonly property real wide: Math.min(brand.px(380), bar.room.width - 28)
    // A low screen: the same things, closer together. Lower still, it scrolls.
    readonly property bool tight: high < brand.px(780)
    readonly property real gap: brand.px(tight ? 11 : 16)
    // Rows with something to press: with the air between them, a finger's height each.
    readonly property real row: Math.max(brand.px(20), brand.finger - brand.px(11))
    // The days get a finger's height too, where the screen has it.
    readonly property real cell: Math.max(brand.px(26), Math.min(Math.max(brand.finger, brand.px(32)), Math.floor((high - brand.px(tight ? 530 : 620)) / 6)))
    function degrees(celsius) { return Logic.degrees(celsius, Shared.fahrenheit).toLocaleString(Qt.locale(), "f", 0) + "°"; }
    function length(seconds) { return Words.t(...Logic.long(seconds)); }
    function capital(words) { return words.charAt(0).toUpperCase() + words.slice(1); }

    Brand { id: brand }
    Layout.preferredWidth: wide
    Layout.minimumWidth: wide
    Layout.maximumWidth: wide
    readonly property real tall: Math.min(column.implicitHeight + 2 * column.y, high)
    property real least: tall
    Layout.preferredHeight: tall
    Layout.minimumHeight: least
    Layout.maximumHeight: tall
    // The window follows, but where rows arrive while it is still being put on the screen, the
    // answer to an earlier wish can come last and undo the later one. So it is looked at
    // afterwards, and asked for again. (A new least height is what Plasma acts on.)
    readonly property bool short: height > 0 && height + 1.5 < tall
    Timer {
        interval: 120
        repeat: true
        running: panel.bar.expanded && panel.short
        onTriggered: { panel.least = 0; panel.least = Qt.binding(() => panel.tall); }
    }
    onHeightChanged: page.returnToBounds()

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

    // What this computer says of itself arrives after the panel is open. Rows are otherwise
    // measured with the next picture only, and then the window can stay too short for them.
    readonly property string shape: {
        const h = bar.here, lights = h.light && h.light.there ? h.light.list.length : 0;
        return [h.sound && h.sound.there, lights, h.wifi && h.wifi.there, h.bluetooth && h.bluetooth.there, h.told && h.told.there, h.told ? h.told.newest.length : 0,
                h.helpers ? h.helpers.rows.length : 0, h.reach, alarms.alarms.length, alarms.timers.length, open].join();
    }
    onShapeChanged: Qt.callLater(measure)
    function measure() { inside(column); }
    function inside(item) {
        for (const child of item.children) inside(child);
        if (item.forceLayout) item.forceLayout();
    }

    focus: true
    // (It opens at its top: the focus on the month may scroll there first.)
    function fresh() { month.today(); month.forceActiveFocus(); page.contentY = 0; }
    Component.onCompleted: fresh()
    Connections {
        target: panel.bar
        function onExpandedChanged() {
            if (panel.bar.expanded) panel.fresh();
            else if (panel.short) console.warn("Tlonix clock: its window stayed at " + panel.height + " of " + panel.tall);
        }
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

    component Head: Text { color: brand.inkFaint; font.family: brand.sans; font.pixelSize: brand.px(11); textFormat: Text.PlainText }
    component Say: Text { color: brand.inkSoft; font.family: brand.sans; font.pixelSize: brand.px(13); textFormat: Text.PlainText }
    // A sentence, as many lines as it takes.
    component Note: Say { width: parent.width; wrapMode: Text.Wrap }
    component Rule: Rectangle { width: parent.width; height: 1; color: brand.line }
    // A time in a list.
    component Hour: Text { color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(15); font.features: ({ "tnum": 1 }) }
    // Words to press, as many to a line as there is room for.
    component Some: Flow { spacing: brand.px(18) }
    component One: Word { height: Math.max(implicitHeight, panel.row) }

    Flickable {
        id: page
        anchors.fill: parent
        contentHeight: column.implicitHeight + 2 * column.y
        boundsBehavior: Flickable.StopAtBounds
        clip: contentHeight > height
        Controls.ScrollBar.vertical: Controls.ScrollBar { id: side; width: 5; background: null; policy: Controls.ScrollBar.AsNeeded
            contentItem: Rectangle { radius: 3; color: brand.lineStrong; opacity: side.active || side.hovered ? 1 : 0.35; visible: side.size < 1 }
        }

    Column {
        id: column
        x: 20; y: 20
        width: page.width - 40
        spacing: panel.gap

        // ── what rings, before all else ──
        Repeater {
            model: panel.alarms.alarms.concat(panel.alarms.timers).filter(id => panel.alarms.things[id].ringing)
            Ends {
                id: ring
                required property string modelData
                readonly property var it: panel.alarms.things[modelData] || ({})
                least: panel.row
                wants: what.implicitWidth
                Text {
                    id: what
                    width: parent.width
                    wrapMode: Text.Wrap
                    text: ring.it.kind === "Alarm" ? Shared.time(new Date(2000, 0, 1, ring.it.hours, ring.it.minutes)) : Words.t("Time is up: {length}", { length: panel.length(ring.it.length || 0) })
                    color: brand.accent
                    font.family: brand.serif
                    font.pixelSize: brand.px(28)
                    font.features: ({ "lnum": 1 })
                }
                end: [
                    Word { visible: ring.it.kind === "Alarm"; font.pixelSize: brand.px(13); text: Words.t("5 more minutes"); onPressed: panel.alarms.later(ring.modelData) },
                    Word { font.pixelSize: brand.px(13); on: true; font.underline: true; text: Words.t("Stop ringing"); onPressed: panel.alarms.stop(ring.modelData) }
                ]
            }
        }

        // ── the hour, and the weather here ──
        Column {
            width: parent.width
            Ends {
                wants: hour.implicitWidth
                Text {
                    id: hour
                    text: Shared.time(panel.now)
                    color: brand.ink
                    font.family: brand.serif
                    font.pixelSize: brand.px(panel.tight ? 42 : 54)
                    font.features: ({ "lnum": 1, "tnum": 1 })
                    lineHeight: 0.9
                }
                end: Row {
                    visible: panel.weather !== null && !panel.old
                    spacing: brand.px(10)
                    Kirigami.Icon { width: brand.px(40); height: width; source: panel.weather ? Logic.icon(panel.weather.code, panel.weather.day) : "" }
                    Column {
                        anchors.verticalCenter: parent.verticalCenter
                        Row {
                            Text { text: panel.weather ? panel.degrees(panel.weather.temp) : ""; color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(22) }
                            Word {
                                y: brand.px(3)
                                horizontalAlignment: Text.AlignLeft
                                text: Shared.fahrenheit ? "F" : "C"
                                says: Shared.fahrenheit ? Words.t("Show degrees Celsius") : Words.t("Show degrees Fahrenheit")
                                onPressed: Shared.set("units", Shared.fahrenheit ? "c" : "f")
                            }
                        }
                        Head { text: panel.weather ? Words.of(Logic.sky(panel.weather.code)[0]) : "" }
                    }
                }
            }
            Note { text: panel.now.toLocaleDateString(Qt.locale(), Locale.LongFormat); font.family: brand.serif; font.italic: true; font.pixelSize: brand.px(19) }
        }

        Today { width: parent.width; bar: panel.bar; now: panel.now; gap: panel.gap; row: panel.row }
        Switches { width: parent.width; bar: panel.bar; gap: panel.gap }
        Rule {}

        // ── the rest: one of them open ──
        Some {
            width: parent.width
            Repeater {
                model: [["month", Words.t("Month")], ["weather", Words.t("Weather")], ["alarms", Words.t("Alarms")], ["cities", Words.t("Cities")], ["news", Words.t("News")]]
                One {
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
            visible: panel.open === "weather"
            spacing: panel.gap
            // Its room is kept while the answer is on its way: nothing jumps under a hand.
            Row {
                id: forecast
                // Where the letters are large and the screen is not, the night's degrees go below the day's.
                readonly property bool beside: width / 5 >= brand.px(56)
                width: parent.width
                height: brand.px(beside ? 59 : 76)
                visible: panel.weather !== null || (Shared.wantsWeather && Shared.place !== null && !Shared.weatherSays)
                Repeater {
                    model: panel.weather ? panel.weather.days.filter(d => Logic.away(panel.now, d.date) >= 0) : []
                    Column {
                        id: ahead
                        required property var modelData
                        readonly property bool today: Logic.sameDay(modelData.date, panel.now)
                        readonly property string high: panel.degrees(modelData.high)
                        readonly property string low: panel.degrees(modelData.low)
                        width: forecast.width / 5
                        spacing: brand.px(3)
                        Accessible.role: Accessible.StaticText
                        Accessible.name: Words.t("{day}: {sky}, {high} to {low}", { day: today ? Words.t("Today") : Qt.locale().standaloneDayName(modelData.date.getDay(), Locale.LongFormat), sky: Words.of(Logic.sky(modelData.code)[0]), high: high, low: low })
                        Head { anchors.horizontalCenter: parent.horizontalCenter; text: ahead.today ? Words.t("Today") : Qt.locale().standaloneDayName(ahead.modelData.date.getDay(), Locale.ShortFormat) }
                        Kirigami.Icon { anchors.horizontalCenter: parent.horizontalCenter; width: brand.px(24); height: width; source: Logic.icon(ahead.modelData.code, true) }
                        Grid {
                            anchors.horizontalCenter: parent.horizontalCenter
                            columns: forecast.beside ? 2 : 1
                            columnSpacing: brand.px(5)
                            horizontalItemAlignment: Grid.AlignHCenter
                            Text { text: ahead.high; color: brand.ink; font.family: brand.sans; font.pixelSize: brand.px(12) }
                            Text { text: ahead.low; color: brand.inkFaint; font.family: brand.sans; font.pixelSize: brand.px(12) }
                        }
                    }
                }
            }
            Ends {
                least: brand.finger - 2 * brand.px(11)
                wants: Math.min(source.implicitWidth, brand.px(170))
                Head {
                    id: source
                    readonly property string from: panel.weather && panel.old ? Shared.time(new Date(Shared.weatherAt)) : ""
                    width: parent.width
                    wrapMode: Text.Wrap
                    text: !Shared.place ? Words.t("No place is known here, so no weather.")
                        : !Shared.wantsWeather ? Words.t("The weather is off; nothing is asked.")
                        : Shared.weatherSays ? Shared.weatherSays
                        : !Shared.placeName ? (from ? Words.t("Open-Meteo, for your area, from {time}", { time: from }) : Words.t("Open-Meteo, for your area"))
                        : from ? Words.t("Open-Meteo, for {place}, from {time}", { place: Shared.placeName, time: from }) : Words.t("Open-Meteo, for {place}", { place: Shared.placeName })
                }
                end: Word {
                    visible: Shared.place !== null
                    font.pixelSize: brand.px(11)
                    text: Shared.wantsWeather ? Words.t("Turn off") : Words.t("Turn on")
                    says: Shared.wantsWeather ? Words.t("Turn off the weather") : Words.t("Turn on the weather")
                    onPressed: Shared.set("weather", !Shared.wantsWeather)
                }
            }
        }

        Column {
            width: parent.width
            visible: panel.open === "month"
            spacing: panel.gap
            Ends {
                least: panel.row
                wants: title.implicitWidth
                Text {
                    id: title
                    width: parent.width
                    text: panel.capital(Words.t("{month} {year}", { month: Qt.locale().standaloneMonthName(month.month, Locale.LongFormat), year: month.year }))
                    color: brand.ink
                    font.family: brand.serif
                    font.pixelSize: brand.px(22)
                    font.features: ({ "lnum": 1 })
                }
                end: [
                    Word { anchors.verticalCenter: parent.verticalCenter; text: "‹"; font.pixelSize: brand.px(18); says: Words.t("The month before"); onPressed: month.turn(-1) },
                    Word { anchors.verticalCenter: parent.verticalCenter; text: Words.t("Today"); onPressed: month.today() },
                    Word { anchors.verticalCenter: parent.verticalCenter; text: "›"; horizontalAlignment: Text.AlignRight; font.pixelSize: brand.px(18); says: Words.t("The month after"); onPressed: month.turn(1) }
                ]
            }
            Month { id: month; width: parent.width; now: panel.now; first: Shared.first; cellHeight: panel.cell }
            Head {
                readonly property int days: Logic.away(panel.now, month.chosen)
                readonly property var how: Logic.awayWords(days)
                readonly property string week: Words.t("Week {n}", { n: Logic.week(month.chosen) })
                width: parent.width
                wrapMode: Text.Wrap
                text: days ? Words.t(how[0], { date: month.chosen.toLocaleDateString(Qt.locale(), Locale.LongFormat), n: how[1].n }) + ". " + week : week
            }
        }

        Column {
            width: parent.width
            visible: panel.open === "alarms"
            spacing: brand.px(12)
            Note { visible: !panel.alarms.there; text: Words.t("The clock app is not on this computer.") }
            Note { visible: text.length > 0; text: panel.alarms.trouble; color: brand.warn }
            Repeater {
                model: panel.alarms.timers
                Ends {
                    id: timer
                    required property string modelData
                    readonly property var it: panel.alarms.things[modelData] || ({})
                    visible: !it.ringing
                    least: panel.row
                    wants: lasts.x + lasts.implicitWidth
                    Item {
                        width: parent.width
                        height: Math.max(rest.height, lasts.height)
                        Hour { id: rest; anchors.verticalCenter: parent.verticalCenter; text: timer.it.running ? Logic.left(Logic.remains(timer.it, Math.max(panel.tick, timer.it.seen))) : Words.t("Over"); color: timer.it.running ? brand.accent : brand.inkFaint }
                        Head { id: lasts; x: Math.max(brand.px(80), rest.width + brand.px(12)); width: parent.width - x; anchors.verticalCenter: parent.verticalCenter; wrapMode: Text.Wrap; text: Words.t("Timer, {length}", { length: panel.length(timer.it.length || 0) }) }
                    }
                    end: [
                        Word { visible: !timer.it.running; text: Words.t("Start"); says: Words.t("Start this timer again"); onPressed: panel.alarms.again(timer.modelData) },
                        Word { text: Words.t("Remove"); says: Words.t("Remove this timer"); onPressed: panel.alarms.remove(timer.modelData) }
                    ]
                }
            }
            Repeater {
                model: panel.alarms.alarms
                Ends {
                    id: alarm
                    required property string modelData
                    readonly property var it: panel.alarms.things[modelData] || ({})
                    readonly property var when: Logic.repeats(it, panel.now)
                    visible: !it.ringing
                    least: panel.row
                    wants: again.x + again.implicitWidth
                    Item {
                        width: parent.width
                        height: Math.max(rings.height, again.height)
                        Hour { id: rings; anchors.verticalCenter: parent.verticalCenter; text: Shared.time(new Date(2000, 0, 1, alarm.it.hours || 0, alarm.it.minutes || 0)); color: alarm.it.enabled ? brand.ink : brand.inkFaint }
                        Head {
                            id: again
                            x: Math.max(brand.px(80), rings.width + brand.px(12))
                            width: parent.width - x
                            anchors.verticalCenter: parent.verticalCenter
                            wrapMode: Text.Wrap
                            text: alarm.it.snoozedLength ? Words.t("Again at {time}", { time: Shared.time(new Date(alarm.it.nextRingTime * 1000)) })
                                : Words.t(alarm.when[0], { n: alarm.when[1].n, days: (alarm.when[1].days || []).map(d => Qt.locale().standaloneDayName(d, Locale.ShortFormat)).join(", ") })
                        }
                    }
                    end: [
                        Word { text: alarm.it.enabled ? Words.t("On") : Words.t("Off"); on: !!alarm.it.enabled; says: alarm.it.enabled ? Words.t("Alarm on: turn it off") : Words.t("Alarm off: turn it on"); onPressed: panel.alarms.switchAlarm(alarm.modelData, !alarm.it.enabled) },
                        Word { text: Words.t("Remove"); says: Words.t("Remove this alarm"); onPressed: panel.alarms.remove(alarm.modelData) }
                    ]
                }
            }
            // A new timer, and a new alarm: what they are called stands in one column.
            Item {
                id: starting
                readonly property real column: Math.max(timerWord.implicitWidth, alarmWord.implicitWidth) + brand.px(14)
                visible: panel.alarms.there
                width: parent.width
                height: minutes.height
                Say { id: timerWord; height: Math.max(implicitHeight, panel.row); verticalAlignment: Text.AlignVCenter; text: Words.t("Timer") }
                Some {
                    id: minutes
                    x: starting.column
                    width: parent.width - x
                    Repeater {
                        model: [5, 10, 25, 60]
                        One { required property int modelData; text: Words.t("{n} min", { n: modelData }); says: Words.t("Start a timer of {n} minutes", { n: modelData }); onPressed: panel.alarms.addTimer(modelData * 60) }
                    }
                }
            }
            Item {
                id: setting
                visible: panel.alarms.there
                property int days: 0
                property bool bad: false
                readonly property real air: brand.px(14)
                // On one line if they fit; else the days go below, and "Set" stays beside the time.
                readonly property bool one: at.x + at.width + air + choice.width + air + put.width <= width
                width: parent.width
                height: one ? at.height : choice.y + choice.height
                Say { id: alarmWord; anchors.verticalCenter: at.verticalCenter; text: Words.t("Alarm") }
                Line {
                    id: at
                    x: starting.column
                    width: brand.px(84)
                    asks: "7:30"
                    says: Words.t("Time for the alarm, like 7:30")
                    onEntered: setting.set()
                    border.color: setting.bad ? brand.warn : brand.line
                    onTextChanged: setting.bad = false
                }
                function set() {
                    const t = Logic.hour(at.text);
                    if (t) panel.alarms.addAlarm(t[0], t[1], days, ok => { if (ok) at.text = ""; });
                    else bad = true;
                }
                Row {
                    id: choice
                    spacing: setting.air
                    x: setting.one ? at.x + at.width + setting.air : Math.max(0, Math.min(at.x, setting.width - width))
                    y: setting.one ? 0 : Math.max(at.height + brand.px(6), brand.finger)
                    height: at.height
                    Repeater {
                        model: [[0, Words.t("Once")], [31, Words.t("Weekdays")], [127, Words.t("Daily")]]
                        Word { required property var modelData; anchors.verticalCenter: parent.verticalCenter; text: modelData[1]; on: setting.days === modelData[0]; font.underline: on; onPressed: setting.days = modelData[0] }
                    }
                }
                Word { id: put; anchors.verticalCenter: at.verticalCenter; x: (setting.one ? choice.x + choice.width : at.x + at.width) + setting.air; text: Words.t("Set"); says: Words.t("Set the alarm"); onPressed: setting.set() }
            }
            One { visible: panel.alarms.there; text: Words.t("Open the clock app"); onPressed: panel.bar.openApp() }
        }

        Column {
            width: parent.width
            visible: panel.open === "cities"
            spacing: brand.px(12)
            Repeater {
                model: Shared.cities
                Ends {
                    id: city
                    required property string modelData
                    readonly property string name: Shared.cityOf(modelData)
                    readonly property int days: Logic.away(panel.now, there.dateTime)
                    least: panel.row
                    wants: brand.px(130) + clock.width
                    PlasmaClock.Clock { id: there; timeZone: Logic.zoneOf(city.modelData) }
                    Item {
                        width: parent.width
                        height: Math.max(called.height, clock.height)
                        Say { id: called; anchors.verticalCenter: parent.verticalCenter; width: clock.x - brand.px(10); elide: Text.ElideRight; text: city.name }
                        Row {
                            id: clock
                            x: Math.min(brand.px(130), parent.width - width)
                            anchors.verticalCenter: parent.verticalCenter
                            spacing: brand.px(10)
                            Hour { text: Shared.time(there.dateTime) }
                            Head { anchors.verticalCenter: parent.verticalCenter; text: city.days > 0 ? Words.t("tomorrow") : city.days < 0 ? Words.t("yesterday") : there.timeZoneOffset }
                        }
                    }
                    end: Word { text: Words.t("Remove"); says: Words.t("Remove {name}", { name: city.name }); onPressed: Shared.dropCity(city.modelData) }
                }
            }
            Line { id: seek; readonly property var hits: Shared.findCities(text); width: parent.width; visible: Shared.cities.length < 6; asks: Words.t("A city, like Tokyo or Lisbon"); onEntered: if (hits.length) { Shared.addCity(hits[0]); text = ""; } }
            Note { visible: seek.visible && seek.text.trim().length > 2 && seek.hits.length === 0; text: Words.t("No such city here. Try a larger one near it."); font.pixelSize: brand.px(12) }
            Some {
                width: parent.width
                visible: seek.hits.length > 0
                Repeater {
                    model: seek.hits
                    One { required property string modelData; text: Shared.cityOf(modelData); onPressed: { Shared.addCity(modelData); seek.text = ""; } }
                }
            }
        }

        Column {
            width: parent.width
            visible: panel.open === "news"
            topPadding: Shared.news.length ? brand.px(9) : 0
            spacing: brand.px(14)
            Note { visible: Shared.sources.length === 0; text: Words.t("No news here unless you want some. Name a paper or a blog you trust; it is read only when you open the clock.") }
            Repeater {
                model: Shared.news
                Column {
                    id: item
                    required property var modelData
                    width: column.width
                    Word { width: parent.width; elide: Text.ElideRight; font.pixelSize: brand.px(13); on: true; text: item.modelData.words; onPressed: { Qt.openUrlExternally(item.modelData.at); panel.bar.expanded = false; } }
                    Head { width: parent.width; elide: Text.ElideRight; text: item.modelData.from }
                }
            }
            Line {
                id: feed
                width: parent.width
                asks: Words.t("Its address, like example.org")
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
            Note { visible: text.length > 0; font.pixelSize: brand.px(12); color: feed.busy ? brand.inkSoft : brand.warn; text: feed.busy ? Words.t("Asking there…") : feed.wrong || Shared.newsSays }
            Some {
                width: parent.width
                visible: Shared.sources.length > 0
                Repeater {
                    model: Shared.sources
                    One { required property string modelData; width: Math.min(Math.max(implicitWidth, brand.finger - 14), column.width); elide: Text.ElideRight; text: Logic.host(modelData) + "  ×"; says: Words.t("Remove {name}", { name: Logic.host(modelData) }); onPressed: Shared.dropSource(modelData) }
                }
            }
        }
    }
    }
}
