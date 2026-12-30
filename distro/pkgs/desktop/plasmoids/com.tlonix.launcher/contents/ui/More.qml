// What else can be done with a program (the right button): what the program
// itself offers, and keeping it in the row at the top.
import QtQuick
import org.kde.plasma.extras as PlasmaExtras
import "words.js" as Words

QtObject {
    id: more
    required property var favorites
    signal done()
    property var menu: null

    function open(over, model, index, entry) {
        if (menu) menu.destroy();
        menu = maker.createObject(more, { visualParent: over });
        const add = (text, icon, run) => line.createObject(menu, { text: text, icon: icon, run: run });
        const id = String(entry.favoriteId ?? "");
        if (id && favorites.enabled) {
            if (favorites.isFavorite(id)) add(Words.t("Take from my row"), "bookmark-remove", () => favorites.removeFavorite(id));
            else add(Words.t("Keep in my row"), "bookmark-new", () => favorites.addFavorite(id));
        }
        for (const action of Array.from(entry.actionList ?? [])) {
            if (!action || action.type === "separator" || action.subActions || !action.text) continue;
            add(action.text, action.icon ?? "", () => { if (model.trigger(index, action.actionId, action.actionArgument)) more.done(); });
        }
        if (menu.content.length > 0) menu.openRelative();
    }

    readonly property Component maker: Component { PlasmaExtras.Menu { placement: PlasmaExtras.Menu.BottomPosedLeftAlignedPopup } }
    readonly property Component line: Component {
        PlasmaExtras.MenuItem {
            property var run
            onClicked: run()
        }
    }
}
