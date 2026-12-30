"""Virgil's window: a web view that stays loaded, in one of two shapes.

The guide service starts it once with the window's address and talks to it
over stdin ("show", "window", "hide", "pin", "unpin", "quit"); it answers on
stdout ("shown", "hidden"). Opening is therefore only showing a window that
already holds the page, which is why the shortcut feels instant.

  "show"    the quick window (Meta+Space): frameless and translucent, as tall
            as what it shows (the page says its height in its title, "Virgil
            212"), moved by dragging Virgil's mark, gone on Escape or when
            focus goes elsewhere (not in the first moments after it opens,
            not while a file is being picked, not while pinned).
  "window"  Virgil as an app (the "Virgil" entry in the menu and the panel):
            a normal window with the desktop's own frame, moved and resized
            like any other, in the task bar, open until it is closed.

The microphone is granted to the guide's own page and to nothing else; the
page cannot navigate away from it.

`--web URL APP_ID NAME` is a third shape, separate from Virgil: a web app
from apps.json in a window of its own (see web_app), used by `tlonix-guide
web ID` when no Chromium-family browser is installed.
"""
import glob
import os
import re
import sys
import time

# No render node (a virtual machine, a machine without a graphics driver):
# Chromium's GPU process would only fail, so draw in software from the start.
if not glob.glob("/dev/dri/renderD*"):
    os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = (os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "") + " --disable-gpu").strip()

from PyQt6.QtCore import QSocketNotifier, Qt, QTimer, QUrl
from PyQt6.QtGui import QColor, QDesktopServices, QIcon, QKeySequence, QShortcut
from PyQt6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineScript, QWebEngineSettings
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import QApplication, QWidget, QVBoxLayout

# Virgil's own address holds the token of the service, so it comes through the
# environment: a command line can be read by everyone on the computer.
URL = os.environ.pop("TLONIX_GUIDE_URL", "") or sys.argv[1]
ORIGIN = QUrl(URL).adjusted(QUrl.UrlFormattingOption.RemovePath | QUrl.UrlFormattingOption.RemoveFragment | QUrl.UrlFormattingOption.RemoveQuery)
WIDTH = int(os.environ.get("TLONIX_GUIDE_WIDTH", "720"))
# The height before the page has said its own: the one line and its margin.
START_HEIGHT = 128
MIN_HEIGHT = 96
# The app window's first size; after that it is the person's.
APP_SIZE = (1100, 740)  # room for the conversation and the stage beside it
# Focus can wobble while a window is being mapped and activated (a panel
# click, Wayland's activation): the quick window ignores losing it this long.
GRACE_MS = 700


def ours(url):
    return url.scheme() == ORIGIN.scheme() and url.host() == ORIGIN.host() and url.port() == ORIGIN.port()


class Page(QWebEnginePage):
    def __init__(self, profile, parent, window):
        super().__init__(profile, parent)
        self.window = window

    def acceptNavigationRequest(self, url, kind, main_frame):
        return ours(url) or not main_frame

    def createWindow(self, kind):
        # A link that opens elsewhere (an app's own page) goes to the browser.
        page = QWebEnginePage(self.profile(), self)
        page.urlChanged.connect(lambda url: (QDesktopServices.openUrl(url), page.deleteLater()))
        return page

    def chooseFiles(self, mode, old, accepted):
        # The file picker takes the focus: the quick window stays while it is up.
        self.window.picking = True
        try:
            return super().chooseFiles(mode, old, accepted)
        finally:
            self.window.picking = False
            QTimer.singleShot(0, self.window.activateWindow)

    def javaScriptConsoleMessage(self, level, message, line, source):
        if level == QWebEnginePage.JavaScriptConsoleMessageLevel.ErrorMessageLevel:
            sys.stderr.write(f"[window] {message}\n")


class Window(QWidget):
    def __init__(self, profile):
        super().__init__()
        self.pinned = False
        self.picking = False
        self.shown_at = 0
        self.mode = None
        self.app_geometry = None
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.shape("popup")
        lay = QVBoxLayout(self)
        lay.setContentsMargins(0, 0, 0, 0)
        self.view = QWebEngineView(self)
        page = Page(profile, self.view, self)
        page.setBackgroundColor(QColor(0, 0, 0, 0))
        s = page.settings()
        s.setAttribute(QWebEngineSettings.WebAttribute.ShowScrollBars, False)
        s.setAttribute(QWebEngineSettings.WebAttribute.LocalStorageEnabled, True)
        # The speaking key is not a click in the page. Without this the page may
        # record but not hear how loud it is, so never when the talking stops.
        s.setAttribute(QWebEngineSettings.WebAttribute.PlaybackRequiresUserGesture, False)
        if hasattr(page, "permissionRequested"):
            page.permissionRequested.connect(self.on_permission)
        else:
            page.featurePermissionRequested.connect(self.on_feature)
        page.titleChanged.connect(self.on_title)
        # Qt WebEngine names the browser's speech recogniser but carries none:
        # the first use kills the page ("No binder found for interface
        # media.mojom.SpeechRecognizer") and the window goes empty. Say so to
        # the page before it runs, so the microphone records and Virgil's own
        # speech model writes it down.
        no_recogniser = QWebEngineScript()
        no_recogniser.setName("no-speech-recogniser")
        no_recogniser.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        no_recogniser.setWorldId(QWebEngineScript.ScriptWorldId.MainWorld)
        no_recogniser.setSourceCode("delete window.SpeechRecognition; delete window.webkitSpeechRecognition;"
                                    "window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined;")
        page.scripts().insert(no_recogniser)
        # Whatever else ends the page, it comes back rather than leaving a
        # transparent window.
        page.renderProcessTerminated.connect(self.on_page_ended)
        page.loadFinished.connect(self.on_loaded)
        self.view.setPage(page)
        self.view.setUrl(QUrl(URL))
        lay.addWidget(self.view)
        QShortcut(QKeySequence(Qt.Key.Key_Escape), self, activated=self.escape)
        QApplication.instance().applicationStateChanged.connect(self.on_state)

    def on_permission(self, permission):
        if ours(permission.origin()) and permission.permissionType() in (
            permission.PermissionType.MediaAudioCapture,
            permission.PermissionType.ClipboardReadWrite,
        ):
            permission.grant()
        else:
            permission.deny()

    def on_feature(self, url, feature):
        page = self.view.page()
        ok = ours(url) and feature == QWebEnginePage.Feature.MediaAudioCapture
        page.setFeaturePermission(url, feature, QWebEnginePage.PermissionPolicy.PermissionGrantedByUser if ok else QWebEnginePage.PermissionPolicy.PermissionDeniedByUser)

    def tallest(self):
        """Most of the screen the window is on: the rest scrolls inside the card."""
        screen = self.screen() or QApplication.primaryScreen()
        return max(MIN_HEIGHT, int(screen.availableGeometry().height() * 0.72)) if screen else 640

    def roomy(self):
        """The app window's first size: APP_SIZE, or what a small screen has
        room for. On Wayland a program is told the screen's size and not how
        much of it panels take, so a sixth of the height is left to them and
        to the title bar."""
        screen = self.screen() or QApplication.primaryScreen()
        if not screen:
            return APP_SIZE
        room = screen.geometry()
        return min(APP_SIZE[0], int(room.width() * 0.92)), min(APP_SIZE[1], int(room.height() * 5 / 6))

    def shape(self, mode):
        """The quick window or the app window. KWin's script (kwin-guide.js)
        tells them apart by the title: "Virgil" is the app."""
        if mode == self.mode:
            return
        if self.mode == "app":
            self.app_geometry = self.geometry()
        was = self.isVisible()
        if was:
            self.hide()
        self.mode = mode
        if mode == "app":
            self.setWindowFlags(Qt.WindowType.Window)
            self.setWindowTitle("Virgil")
            if self.app_geometry:
                self.setGeometry(self.app_geometry)
            else:
                self.resize(*self.roomy())
        else:
            self.setWindowFlags(Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowStaysOnTopHint)
            self.setWindowTitle("Virgil (quick)")
            self.resize(WIDTH, START_HEIGHT)
        if hasattr(self, "view"):
            self.js(f"window.__guide && window.__guide.mode && window.__guide.mode('{mode}')")

    def on_page_ended(self, status, code):
        sys.stderr.write(f"[window] the page ended ({status}, {code}); loading it again\n")
        QTimer.singleShot(300, lambda: self.view.setUrl(QUrl(URL)))

    def on_title(self, title):
        if title == "Virgil move":
            # Virgil's mark was pressed in the quick window: the desktop moves it.
            handle = self.windowHandle()
            if handle and self.mode == "popup":
                handle.startSystemMove()
            return
        if self.mode == "app":
            return
        # "Virgil 212": the height the page needs, margin included.
        parts = title.rsplit(" ", 1)
        if len(parts) != 2 or not parts[1].isdigit():
            return
        height = max(MIN_HEIGHT, min(int(parts[1]), self.tallest()))
        if height != self.height():
            self.resize(WIDTH, height)

    def js(self, code):
        self.view.page().runJavaScript(code)

    def tell(self, code):
        """The same, for a page that may still be loading: said once it can
        hear, for at most a minute."""
        self.js(f"(function say(n) {{ if (window.__guide) {{ {code} }} else if (n) setTimeout(say, 50, n - 1); }})(1200)")

    def on_loaded(self, ok):
        """A page that came after the window, as at the first login on a slow
        computer, or came again: it does not know its form yet."""
        if ok and self.isVisible():
            self.tell(self.form() + " window.__guide.shown();")

    def form(self):
        # The card may grow to what this screen allows, less the window's own margin.
        return f"document.documentElement.style.setProperty('--g-max', '{self.tallest() - 48}px'); window.__guide.mode('{self.mode}');"

    def show_now(self, mode="popup"):
        self.shape(mode)
        self.shown_at = time.monotonic()
        if self.isMinimized():
            self.showNormal()
        self.show()
        self.raise_()
        self.activateWindow()
        self.view.setFocus()
        self.tell(self.form() + " window.__guide.shown();")
        # Said once the event loop has mapped the window, so the service's
        # "shown in N ms" measures what a person waits for.
        QTimer.singleShot(0, lambda: say("shown"))

    def hide_and_say(self):
        if not self.isVisible():
            return
        self.js("window.__guide && window.__guide.hidden()")
        self.hide()
        say("hidden")

    def escape(self):
        # Escape first asks the page to cancel listening, thinking or a build.
        # If nothing is running, the quick window closes as a menu would.
        self.view.page().runJavaScript(
            "window.__guide && window.__guide.escape ? window.__guide.escape() : false",
            self.escape_done,
        )

    def escape_done(self, handled):
        if handled:
            return
        if self.mode == "popup":
            self.hide_and_say()

    def closeEvent(self, event):
        # The window's own close button: put away, still loaded for next time.
        event.ignore()
        self.hide_and_say()

    def keeps_open(self):
        return self.mode == "app" or self.pinned or self.picking or (time.monotonic() - self.shown_at) * 1000 < GRACE_MS

    def on_state(self, st):
        # Focus went elsewhere: the quick window closes, as a menu would.
        if st != Qt.ApplicationState.ApplicationActive and self.isVisible() and not self.keeps_open():
            QTimer.singleShot(120, self.maybe_hide)

    def maybe_hide(self):
        if QApplication.applicationState() != Qt.ApplicationState.ApplicationActive and not self.keeps_open():
            self.hide_and_say()


def say(word):
    sys.stdout.write(word + "\n")
    sys.stdout.flush()


class WebAppPage(QWebEnginePage):
    """A web app's page: it may go anywhere a sign-in takes it; a link that
    asks for a new window opens in the person's browser instead."""

    def createWindow(self, kind):
        page = QWebEnginePage(self.profile(), self)
        page.urlChanged.connect(lambda url: (QDesktopServices.openUrl(url), page.deleteLater()))
        return page


def web_app(url, app_id, name):
    """A web app in a window of its own (`tlonix-guide web ID` without a
    Chromium-family browser): its own profile, so a sign-in stays, and the
    desktop file name its menu entry has, so the panel groups them."""
    QApplication.setDesktopFileName(app_id)
    app = QApplication(sys.argv[:1] + ["--name", app_id])
    app.setApplicationName(app_id)
    app.setWindowIcon(QIcon.fromTheme("applications-internet"))
    state = os.path.join(os.environ.get("XDG_STATE_HOME", os.path.expanduser("~/.local/state")), "tlonix-guide", "web-apps", app_id)
    profile = QWebEngineProfile(app_id)
    profile.setPersistentStoragePath(state)
    profile.setCachePath(os.path.join(state, "cache"))
    profile.setPersistentCookiesPolicy(QWebEngineProfile.PersistentCookiesPolicy.ForcePersistentCookies)
    # The engine is Chromium; some sites refuse a browser they do not know by name.
    profile.setHttpUserAgent(re.sub(r"QtWebEngine/\S+ ", "", profile.httpUserAgent()))
    view = QWebEngineView()
    view.setPage(WebAppPage(profile, view))
    view.setWindowTitle(name)
    view.page().titleChanged.connect(lambda t: view.setWindowTitle(t or name))
    view.resize(1100, 780)
    view.setUrl(QUrl(url))
    view.show()
    sys.exit(app.exec())


class Plain:
    """What Page asks of its window, for a window that never hides by itself."""

    picking = False

    def activateWindow(self):
        pass


def own_app(app_id, name):
    """Loki or OrangeCat (`--own APP_ID NAME`): a page of Virgil's own service
    in an ordinary window, with the app's own name and icon. Nothing is kept:
    the address, with the token in it, came through the environment."""
    QApplication.setDesktopFileName(app_id)
    app = QApplication(sys.argv[:1] + ["--name", app_id])
    app.setApplicationName(app_id)
    app.setWindowIcon(QIcon.fromTheme(app_id))
    profile = QWebEngineProfile()
    view = QWebEngineView()
    page = Page(profile, view, Plain())
    page.setBackgroundColor(QColor("#0b0b0e"))
    view.setPage(page)
    view.setWindowTitle(name)
    view.setMinimumSize(380, 480)
    view.resize(1100, 780)
    # A page that ended is loaded again; not over and over when it ends at once.
    ended = []

    def again(status, code):
        ended.append(code)
        if len(ended) <= 3:
            QTimer.singleShot(500, lambda: view.setUrl(QUrl(URL)))

    page.renderProcessTerminated.connect(again)
    view.setUrl(QUrl(URL))
    view.show()
    code = app.exec()
    # The page goes before its profile, or the engine complains at the end.
    view.setPage(None)
    page.deleteLater()
    sys.exit(code)


def main():
    if len(sys.argv) >= 4 and sys.argv[1] == "--own":
        return own_app(sys.argv[2], sys.argv[3])
    if len(sys.argv) >= 5 and sys.argv[1] == "--web":
        return web_app(sys.argv[2], sys.argv[3], sys.argv[4])
    QApplication.setDesktopFileName("tlonix-guide")
    app = QApplication(sys.argv[:1] + ["--name", "tlonix-guide"])
    app.setApplicationName("tlonix-guide")
    # Virgil's own icon, wherever a window list or a switcher shows one.
    app.setWindowIcon(QIcon.fromTheme("tlonix-virgil"))
    app.setQuitOnLastWindowClosed(False)
    state = os.path.join(os.environ.get("XDG_STATE_HOME", os.path.expanduser("~/.local/state")), "tlonix-guide", "web")
    profile = QWebEngineProfile("tlonix-guide")
    profile.setPersistentStoragePath(state)
    profile.setCachePath(os.path.join(state, "cache"))
    win = Window(profile)

    def on_stdin():
        line = sys.stdin.readline()
        if not line:
            app.quit()
            return
        word = line.strip()
        if word == "show":
            win.show_now("popup")
        elif word == "window":
            win.show_now("app")
        elif word == "hide":
            win.hide_and_say()
        elif word == "pin":
            win.pinned = True
        elif word == "unpin":
            win.pinned = False
        elif word == "quit":
            app.quit()

    notifier = QSocketNotifier(sys.stdin.fileno(), QSocketNotifier.Type.Read)
    notifier.activated.connect(on_stdin)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
