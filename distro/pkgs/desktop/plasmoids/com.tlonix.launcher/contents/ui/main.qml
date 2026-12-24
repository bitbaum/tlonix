// The launcher: the emblem in the panel, and behind it every program of this
// computer on one sheet. Your own row first, everything else under it by
// name, and a line to type in that also reaches Virgil. No categories: with
// a line to type in, nobody needs to know which shelf a program is on.
//
// The programs, the search and the ways to end a session come from Plasma's
// own models (org.kde.plasma.private.kicker), the same ones its menu uses.
import QtQuick
import QtQuick.Layouts
import org.kde.kirigami as Kirigami
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.plasmoid
import org.kde.plasma.plasma5support as P5Support
import org.kde.plasma.private.kicker as Kicker
import "words.js" as Words

PlasmoidItem {
    id: root

    Plasmoid.icon: Plasmoid.configuration.icon
    toolTipMainText: Words.t("Programs")
    toolTipSubText: ""
    preferredRepresentation: compactRepresentation
    Component.onCompleted: Plasmoid.activationTogglesExpanded = true

    readonly property Kicker.RootModel programs: Kicker.RootModel {
        autoPopulate: false
        appletInterface: root
        appNameFormat: 0 // the name, and only the name
        flat: true
        sorted: true
        showSeparators: false
        showTopLevelItems: true
        showAllApps: true
        showAllAppsCategorized: false
        showRecentApps: false
        showRecentDocs: false
        showPowerSession: false
        showFavoritesPlaceholder: false
        highlightNewlyInstalledApps: false
        Component.onCompleted: {
            favoritesModel.initForClient("com.tlonix.launcher.favorites.instance-" + Plasmoid.id);
            if (!Plasmoid.configuration.favoritesFilled) {
                if (favoritesModel.count < 1)
                    favoritesModel.portOldFavorites(Plasmoid.configuration.favorites);
                Plasmoid.configuration.favoritesFilled = true;
            }
        }
    }
    readonly property Kicker.RunnerModel finder: Kicker.RunnerModel {
        appletInterface: root
        mergeResults: true
        // Programs, settings, files used lately, sums and units, and the ways
        // to leave. Not the web: a sentence no program answers to goes to
        // Virgil, not to a search engine.
        runners: ["krunner_services", "krunner_systemsettings", "krunner_recentdocuments", "krunner_placesrunner",
                  "calculator", "unitconverter", "krunner_sessions", "krunner_powerdevil"]
        favoritesModel: root.programs.favoritesModel
    }
    // What was open last, on the first page. Kept by Plasma on this computer
    // only; System Settings, "Recent Files", stops or forgets it.
    readonly property Kicker.RecentUsageModel lately: Kicker.RecentUsageModel {
        shownItems: Kicker.RecentUsageModel.OnlyDocs
        ordering: 0 // the last one first
    }
    // Its favourites stay its own. Those of `programs` are not there before the
    // first look at the menu, and Plasma then falls over them, with the whole
    // desktop, as soon as logind says whether this person may shut down.
    readonly property Kicker.SystemModel endings: Kicker.SystemModel {}

    // What the bars leave free of this screen: the sheet stays inside it.
    readonly property rect room: {
        const free = Plasmoid.containment ? Plasmoid.containment.availableScreenRect : null;
        return free && free.width > 0 ? free : Qt.rect(0, 0, Screen.width, Screen.height);
    }

    // Virgil's own command; the words are one argument, quoted for the shell.
    P5Support.DataSource {
        id: shell
        engine: "executable"
        onNewData: source => disconnectSource(source)
    }
    function virgil(words) {
        const said = String(words || "").trim();
        shell.connectSource(said ? "tlonix-guide ask '" + said.replace(/'/g, "'\\''") + "'" : "tlonix-guide toggle");
        root.expanded = false;
    }

    compactRepresentation: MouseArea {
        id: button
        property bool wasOpen: false
        readonly property bool upright: Plasmoid.formFactor === PlasmaCore.Types.Vertical
        Layout.minimumWidth: upright ? 0 : height
        Layout.minimumHeight: upright ? width : 0
        hoverEnabled: true
        Accessible.name: Words.t("Programs")
        Accessible.role: Accessible.Button
        onPressed: wasOpen = root.expanded
        onClicked: root.expanded = !wasOpen
        Kirigami.Icon {
            anchors.fill: parent
            source: Plasmoid.icon
            active: button.containsMouse
        }
    }

    fullRepresentation: Sheet { launcher: root }
}
