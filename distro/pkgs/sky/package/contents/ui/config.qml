// The settings shown in "Desktop and Wallpaper": where the sky is, and whether
// it may ask for the weather. Everything works with nothing set.
import QtQuick
import QtQuick.Controls as QQC2
import QtQuick.Layouts
import org.kde.kirigami as Kirigami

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

    Place { id: place }

    QQC2.CheckBox {
        id: auto
        Kirigami.FormData.label: "Place:"
        text: "From the time zone"
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: (place.known
               ? "Your time zone is " + place.zone + ": the sky is drawn for " + place.latitude.toFixed(1) + "°, " + place.longitude.toFixed(1) + "°, the city it is named after."
               : (place.zone ? "Your time zone (" + place.zone + ") names no city" : "This desktop does not say which time zone it is in") + ", so there is no place to take from it.")
              + " Untick this to give a place yourself; it is used rounded to 0.1°."
    }
    // Tenths of a degree, so the field cannot hold more precision than is used.
    QQC2.SpinBox {
        id: latitude
        Kirigami.FormData.label: "Latitude:"
        enabled: !auto.checked
        from: -900; to: 900; stepSize: 1; editable: true
        value: Math.round(root.cfg_Latitude * 10)
        onValueModified: root.cfg_Latitude = value / 10
        textFromValue: (v, locale) => (v / 10).toFixed(1) + "°"
        valueFromText: (text, locale) => Math.round(parseFloat(text.replace(",", ".")) * 10) || 0
    }
    QQC2.SpinBox {
        id: longitude
        Kirigami.FormData.label: "Longitude:"
        enabled: !auto.checked
        from: -1800; to: 1800; stepSize: 1; editable: true
        value: Math.round(root.cfg_Longitude * 10)
        onValueModified: root.cfg_Longitude = value / 10
        textFromValue: (v, locale) => (v / 10).toFixed(1) + "°"
        valueFromText: (text, locale) => Math.round(parseFloat(text.replace(",", ".")) * 10) || 0
    }
    QQC2.CheckBox {
        id: weather
        Kirigami.FormData.label: "Weather:"
        text: "Show the real weather"
    }
    QQC2.Label {
        Layout.fillWidth: true
        Layout.maximumWidth: Kirigami.Units.gridUnit * 24
        wrapMode: Text.Wrap
        font: Kirigami.Theme.smallFont
        opacity: 0.75
        text: "When ticked, the wallpaper asks api.open-meteo.com every 15 minutes for the weather at this place, rounded to 0.1° (about eleven kilometres). That request is the only one it makes. Unticked, it makes none: the sun, the moon and the stars are computed on this computer either way."
    }
}
