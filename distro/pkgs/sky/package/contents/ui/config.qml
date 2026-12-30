// The settings shown in "Desktop and Wallpaper": which World stands under the
// sky, where the sky is, and whether it may ask for the weather. Everything
// works with nothing set.
import QtQuick
import QtQuick.Controls as QQC2
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import "today.js" as Today
import "registry.js" as Registry
import "desks.js" as Desks
import "words.js" as Words

Kirigami.FormLayout {
    id: root
    twinFormLayouts: parentLayout
    property alias formLayout: root
    // Handed over by Plasma's dialog.
    property var configDialog
    property var wallpaperConfiguration

    property alias cfg_AutoLocation: auto.checked
    property real cfg_Latitude
    property real cfg_Longitude
    property alias cfg_Weather: weather.checked
    property string cfg_World: "today"
    // What is chosen here stays (0); see main.xml.
    property int cfg_WorldDay: 0
    property int cfg_Quality: -1
    property string cfg_Look: "auto"
    property string cfg_OwnWorlds: ""
    property alias cfg_Emblem: emblem.checked

    Place { id: place }
    // 47,4° where a comma is written. Only the comma: a minus sign or digits of
    // another script would not be read back, and the place would become 0.
    function tenths(degrees, locale) { return Number(degrees).toFixed(1).replace(".", locale.decimalPoint) + "°"; }
    function typed(text, locale) { return Math.round(parseFloat(text.replace(locale.decimalPoint, ".").replace(",", ".")) * 10) || 0; }

    // ── the World ───────────────────────────────────────────────────────
    readonly property var worlds: Registry.REGISTRY.worlds
    // Made on this computer, by Virgil (config/main.xml, OwnWorlds).
    readonly property var made: { try { return JSON.parse(cfg_OwnWorlds || "[]").filter(w => /^my-[a-z0-9-]{1,40}$/.test(w.id) && /^\/[^?#%]+$/.test(w.folder)); } catch (e) { return []; } }
    readonly property var todays: Today.worldOfDay(new Date(), worlds)
    // The one that is chosen (today's, whichever it is), for its line and its haiku. One made here has neither.
    readonly property var shown: worlds.find(w => w.id === (cfg_World === "today" ? todays.id : cfg_World)) || null

    // What can be chosen: today's (whichever it is), each World, or none.
    readonly property var choices: [{ id: "today", name: Words.t("Today’s World"), picture: todays.id, note: Words.of(todays.name) }]
        .concat(worlds.map(w => ({ id: w.id, name: Words.of(w.name), picture: w.id, note: "" })))
        .concat(made.map(w => ({ id: w.id, name: w.name, picture: w.id, from: w.folder, note: "" })))
        .concat([{ id: "none", name: Words.t("No World"), picture: "", note: Words.t("the sky alone") }])

    GridLayout {
        Kirigami.FormData.label: Words.t("World:")
        Kirigami.FormData.labelAlignment: Qt.AlignTop
        // Five across: today's and four Worlds, then four Worlds and none.
        columns: 5
        columnSpacing: Kirigami.Units.smallSpacing
        rowSpacing: Kirigami.Units.smallSpacing
        Repeater {
            model: root.choices
            delegate: QQC2.AbstractButton {
                id: tile
                required property var modelData
                readonly property bool chosen: root.cfg_World === modelData.id
                Layout.fillWidth: true
                Layout.preferredWidth: Kirigami.Units.gridUnit * 6
                Layout.maximumWidth: Kirigami.Units.gridUnit * 8
                Layout.alignment: Qt.AlignTop
                implicitHeight: picture.height + caption.implicitHeight + Kirigami.Units.smallSpacing * 3
                checkable: true
                checked: chosen
                onClicked: { root.cfg_World = modelData.id; root.cfg_WorldDay = 0; }
                Accessible.name: modelData.name + (modelData.note ? ", " + modelData.note : "")
                background: Rectangle {
                    radius: Kirigami.Units.cornerRadius
                    color: tile.chosen ? Qt.alpha(Kirigami.Theme.highlightColor, 0.22) : tile.hovered ? Qt.alpha(Kirigami.Theme.textColor, 0.07) : "transparent"
                    border.width: tile.chosen || tile.visualFocus ? 2 : 0
                    border.color: Kirigami.Theme.highlightColor
                }
                contentItem: Item {
                    Rectangle {
                        id: picture
                        x: Kirigami.Units.smallSpacing; y: Kirigami.Units.smallSpacing
                        width: parent.width - 2 * x; height: Math.round(width * 9 / 16)
                        radius: Kirigami.Units.cornerRadius
                        clip: true
                        // "No World": the colour of a night sky, lighter toward the horizon.
                        gradient: Gradient {
                            GradientStop { position: 0.0; color: "#0b0d18" }
                            GradientStop { position: 1.0; color: "#232a44" }
                        }
                        Image {
                            anchors.fill: parent
                            visible: tile.modelData.picture !== ""
                            source: tile.modelData.from ? "file://" + encodeURI(tile.modelData.from) + "/preview.jpg" : tile.modelData.picture ? "../worlds/" + tile.modelData.picture + ".jpg" : ""
                            sourceSize: Qt.size(320, 180)
                            fillMode: Image.PreserveAspectCrop
                            asynchronous: true
                        }
                    }
                    QQC2.Label {
                        id: caption
                        anchors { left: picture.left; right: picture.right; top: picture.bottom; topMargin: Kirigami.Units.smallSpacing }
                        font: Kirigami.Theme.smallFont
                        elide: Text.ElideRight
                        maximumLineCount: 3
                        wrapMode: Text.Wrap
                        text: tile.modelData.name + (tile.modelData.note ? "\n" + tile.modelData.note : "")
                    }
                }
            }
        }
    }
    QQC2.Label {
        objectName: "worldLine"
        visible: root.shown !== null
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        text: root.shown ? Words.of(root.shown.tagline) : ""
    }
    QQC2.Label {
        objectName: "worldHaiku"
        visible: root.shown !== null
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font.italic: true
        opacity: 0.75
        text: root.shown ? Words.of(root.shown.haiku.join("\n")) : ""
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: Words.t("A World is the place under the sky, lit by this sky and wet by this weather. Today’s World is drawn by lot from the day’s date: every Tlonix desktop has the same one, and it changes at midnight, Greenwich time.")
    }
    QQC2.CheckBox {
        id: emblem
        Kirigami.FormData.label: Words.t("Emblem:")
        text: Words.t("Show the emblem")
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: Words.t("The small turning figure on the desktop is also the door: a click on it goes to the next World. So do Meta+Shift+W, “Another World” in the desktop’s menu, and a word to Virgil.")
    }
    Item { Kirigami.FormData.isSection: true }

    // ── how much of it moves ────────────────────────────────────────────
    readonly property var looks: ["auto", "full", "calm", "still"]
    // What Automatic has chosen on the desktops that are showing the sky now, if this page can see them.
    readonly property string chosen: {
        const seen = [];
        for (const d of Desks.shown()) {
            const said = ({ full: Words.t("Full"), calm: Words.t("Calm"), still: Words.t("Still") })[d.look] + " (" + Words.of(d.why) + ")";
            if (seen.indexOf(said) < 0) seen.push(said);
        }
        return seen.join(", ");
    }
    QQC2.ComboBox {
        id: look
        Kirigami.FormData.label: Words.t("Look:")
        model: [Words.t("Automatic"), Words.t("Full"), Words.t("Calm"), Words.t("Still")]
        currentIndex: Math.max(0, root.looks.indexOf(root.cfg_Look))
        onActivated: index => root.cfg_Look = root.looks[index]
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: Words.t("Full: the World and the sky move. Calm: the World is a picture, drawn again when the sky has changed, and the sky over it goes on, slowly; for a computer that is not fast, or a battery that should last. Still: one picture, made again every five minutes; it costs next to nothing. Automatic measures this computer and chooses: Full where the World comes easily, Calm where it does not, Still where there is no graphics card.")
              + (root.chosen ? " " + Words.t("Now: {looks}.", { looks: root.chosen }) : "")
    }
    QQC2.ComboBox {
        id: quality
        Kirigami.FormData.label: Words.t("Detail:")
        model: [Words.t("Automatic"), Words.t("Low"), Words.t("Medium"), Words.t("High"), Words.t("Finest")]
        currentIndex: Math.max(-1, Math.min(3, root.cfg_Quality)) + 1
        onActivated: index => root.cfg_Quality = index - 1
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: Words.t("How finely the World is drawn. Automatic measures how fast this computer draws it and chooses the finest it draws easily, the same on every screen. Finest is for a strong graphics card.")
    }
    Item { Kirigami.FormData.isSection: true }

    QQC2.CheckBox {
        id: auto
        Kirigami.FormData.label: Words.t("Place:")
        text: Words.t("From the time zone")
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        readonly property var given: ({ zone: place.zone, latitude: root.tenths(place.latitude, Qt.locale()), longitude: root.tenths(place.longitude, Qt.locale()) })
        text: (place.known ? Words.t("Your time zone is {zone}: the sky is drawn for {latitude}, {longitude}, the city it is named after.", given)
               : place.zone ? Words.t("Your time zone ({zone}) names no city, so there is no place to take from it.", given)
               : Words.t("This desktop does not say which time zone it is in, so there is no place to take from it."))
              + " " + Words.t("Untick this to give a place yourself; it is used rounded to 0.1°.")
    }
    // Tenths of a degree, so the field cannot hold more precision than is used.
    QQC2.SpinBox {
        id: latitude
        Kirigami.FormData.label: Words.t("Latitude:")
        enabled: !auto.checked
        from: -900; to: 900; stepSize: 1; editable: true
        value: Math.round(root.cfg_Latitude * 10)
        onValueModified: root.cfg_Latitude = value / 10
        textFromValue: (v, locale) => root.tenths(v / 10, locale)
        valueFromText: (text, locale) => root.typed(text, locale)
    }
    QQC2.SpinBox {
        id: longitude
        Kirigami.FormData.label: Words.t("Longitude:")
        enabled: !auto.checked
        from: -1800; to: 1800; stepSize: 1; editable: true
        value: Math.round(root.cfg_Longitude * 10)
        onValueModified: root.cfg_Longitude = value / 10
        textFromValue: (v, locale) => root.tenths(v / 10, locale)
        valueFromText: (text, locale) => root.typed(text, locale)
    }
    QQC2.CheckBox {
        id: weather
        Kirigami.FormData.label: Words.t("Weather:")
        text: Words.t("Show the real weather")
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: Words.t("When ticked, the wallpaper asks api.open-meteo.com every 15 minutes for the weather at this place, rounded to 0.1° (about eleven kilometres). That request is the only one it makes. Unticked, it makes none: the sun, the moon and the stars are computed on this computer either way.")
    }
}
