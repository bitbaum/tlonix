import QtQuick
import org.kde.plasma.private.battery as Power
import "words.js" as Words

Text {
    readonly property bool there: power.hasInternalBatteries
    Power.BatteryControlModel { id: power }
    Brand { id: brand }
    textFormat: Text.PlainText
    text: power.pluggedIn ? Words.t("Battery {n}%, plugged in", { n: power.percent }) : Words.t("Battery {n}%", { n: power.percent })
    color: !power.pluggedIn && power.percent <= 15 ? brand.warn : brand.ink
    font.family: brand.sans
    font.pixelSize: brand.px(14)
}
