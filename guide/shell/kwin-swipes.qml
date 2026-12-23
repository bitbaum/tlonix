// Loaded into KWin by the guide service, like kwin-guide.js. Three fingers
// down and three up: the two swipes of a touchpad that Plasma leaves without
// a use when the desktops are in one row (sideways switches between them,
// four up shows every open window, four down every desktop; KWin 6.8,
// virtualdesktops.cpp and overvieweffect.cpp). KWin does the common ones
// itself, so they work at once, and also when Virgil is not running.
//
// What each does is read at the moment of the swipe from kwinrc,
// [Script-tlonix-swipes] (settings swipeDown and swipeUp in catalogue.json).
import QtQuick
import org.kde.kwin

Item {
    id: swipes

    function act(what) {
        if (what === "hide") Workspace.slotToggleShowDesktop();
        else if (what === "windows") overview.call();
        else if (what === "virgil") virgil.call();
    }

    DBusCall {
        id: overview
        service: "org.kde.kglobalaccel"
        path: "/component/kwin"
        dbusInterface: "org.kde.kglobalaccel.Component"
        method: "invokeShortcut"
        arguments: ["Overview"]
    }
    DBusCall {
        id: virgil
        service: "com.tlonix.Guide"
        path: "/com/tlonix/Guide"
        dbusInterface: "com.tlonix.Guide"
        method: "Toggle"
    }

    SwipeGestureHandler {
        direction: SwipeGestureHandler.Direction.Down
        fingerCount: 3
        deviceType: SwipeGestureHandler.Device.Touchpad
        onActivated: swipes.act(KWin.readConfig("Down", "hide"))
    }
    SwipeGestureHandler {
        direction: SwipeGestureHandler.Direction.Up
        fingerCount: 3
        deviceType: SwipeGestureHandler.Device.Touchpad
        onActivated: swipes.act(KWin.readConfig("Up", "windows"))
    }
}
