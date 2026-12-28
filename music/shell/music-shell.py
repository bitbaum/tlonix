"""Klangy's window: a program of its own, not a page in a browser.

    tlonix-music                    opens it, or brings the open one to the front
    tlonix-music --play "WORDS"     plays what the words ask for: "calm, piano, no singing"
    tlonix-music --make "WORDS"     makes a track: "Moonlight as deep house", "something dark"
    tlonix-music --change "WORDS"   changes what plays: "add drum and bass beats, with echo"
    tlonix-music --pause            and --resume

The words go to the window that is open, or to a new one: this is how Virgil
plays music. They stay on this computer.

What it shows is Klangy as it runs on the web (klangy.orangecat.ch), without
its server: the same files, on this computer (music/nix/package.nix), served by
music_server.py. So it opens at once and without a network, and there is no
account in it. Links to the world open in the browser.

What is made there (a file, its parts, a project) is saved to Downloads. The
microphone is given to this page only, and only when its button is pressed.

What plays without a window (world-player.py) goes on here: the page is told
the piece and the second, and the small player ends once the page is heard.

Closing the window ends the program, and the music with it. While it plays,
the desktop's media keys and media controls work it.
"""
import argparse
import glob
import json
import os
import sys

if not glob.glob("/dev/dri/renderD*"):  # no graphics driver: draw in software from the start, as Virgil's window does
    os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = (os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "") + " --disable-gpu").strip()

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from PyQt6.QtCore import QLocale, QSettings, QStandardPaths, QTimer, QUrl
from PyQt6.QtDBus import QDBusConnection, QDBusMessage
from PyQt6.QtGui import QColor, QDesktopServices, QIcon
from PyQt6.QtNetwork import QLocalServer, QLocalSocket
from PyQt6.QtWebEngineCore import QWebEnginePage, QWebEnginePermission, QWebEngineProfile, QWebEngineSettings
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import QApplication

import music_server

APP_ID = "tlonix-music"  # the same name as its menu entry, so the panel shows one icon for it
NAME = "Klangy"
PORT = 7727
WEB = "https://klangy.orangecat.ch"  # the same app on the web: what is new, what comes next
GROUND = "#040405"


def folder(variable, fallback):
    return os.path.join(os.environ.get(variable) or os.path.expanduser(fallback), APP_ID)


def small_player(call, about, *what):
    """Asks the World's player (world-player.py); None when it does not run. It is never started by asking."""
    m = QDBusMessage.createMethodCall("org.mpris.MediaPlayer2.tlonix_world", "/org/mpris/MediaPlayer2", about, call)
    m.setAutoStartService(False)
    m.setArguments(list(what))
    answer = QDBusConnection.sessionBus().call(m, timeout=1000)
    return answer.arguments() if answer.type() == QDBusMessage.MessageType.ReplyMessage else None


def plays_already():
    """What the World's player plays now, as the page understands it: the piece, and the second to go on from."""
    said = small_player("GetAll", "org.freedesktop.DBus.Properties", "org.mpris.MediaPlayer2.Player")
    if not said or said[0].get("PlaybackStatus") != "Playing":
        return {}
    return {"do": "take", "id": said[0]["Metadata"].get("tlonix:id"), "at": said[0]["Position"] / 1e6}


class Page(QWebEnginePage):
    def __init__(self, profile, parent, home, places):
        super().__init__(profile, parent)
        self.home, self.places = home, places
        self.permissionRequested.connect(self.permit)

    def permit(self, asked):
        """Recording the microphone into a piece: the page asks when the person presses its button."""
        at = asked.origin()
        ours = at.host() == self.home.host() and at.port() == self.home.port()
        if ours and asked.permissionType() == QWebEnginePermission.PermissionType.MediaAudioCapture:
            asked.grant()
        else:
            asked.deny()

    def acceptNavigationRequest(self, url, kind, main_frame):
        if not main_frame:
            return True
        ours = url.host() == self.home.host() and url.port() == self.home.port()
        if ours and url.path().strip("/") in self.places:
            return True
        # anything else is a page of Klangy on the web, or the world: it belongs in the browser
        if ours:
            url = QUrl(WEB + url.path())
        if url.scheme() in ("https", "http"):
            QDesktopServices.openUrl(url)
        return False

    def createWindow(self, kind):
        page = QWebEnginePage(self.profile(), self)
        page.urlChanged.connect(lambda url: (QDesktopServices.openUrl(url), page.deleteLater()))
        return page

    def javaScriptConsoleMessage(self, level, message, line, source):
        if level == QWebEnginePage.JavaScriptConsoleMessageLevel.ErrorMessageLevel:
            sys.stderr.write(f"[window] {message}\n")


class Window(QWebEngineView):
    def __init__(self, profile, home, places):
        super().__init__()
        self.setWindowTitle(NAME)
        self.setMinimumSize(360, 480)
        self.kept = QSettings(os.path.join(folder("XDG_STATE_HOME", "~/.local/state"), "window.ini"), QSettings.Format.IniFormat)
        if not self.restoreGeometry(self.kept.value("geometry") or b""):
            self.resize(1200, 780)
        page = Page(profile, self, home, places)
        page.setBackgroundColor(QColor(GROUND))  # never a white flash
        s = page.settings()
        s.setAttribute(QWebEngineSettings.WebAttribute.PlaybackRequiresUserGesture, False)
        s.setAttribute(QWebEngineSettings.WebAttribute.JavascriptCanAccessClipboard, True)  # Copy link
        page.renderProcessTerminated.connect(lambda *_: QTimer.singleShot(300, self.reload))
        # Two never play at once: what the window plays ends what plays without one.
        page.recentlyAudibleChanged.connect(lambda heard: heard and small_player("Stop", "org.mpris.MediaPlayer2.Player"))
        self.setPage(page)
        self.setUrl(home)

    def contextMenuEvent(self, event):
        event.accept()  # a browser's menu (Back, Reload, View source) has no place in an app

    def ask(self, what):
        """The page takes these from a list, so one that comes before it is ready waits there."""
        if what:
            self.page().runJavaScript(f"(window.roomAsks ||= []).push({json.dumps(what)})")

    def front(self):
        if self.isMinimized():
            self.showNormal()
        self.show()
        self.raise_()
        self.activateWindow()

    def closeEvent(self, event):
        self.kept.setValue("geometry", self.saveGeometry())
        super().closeEvent(event)


def places_of(ui):
    """Where the app has a page: "" is English, "de" German, and so on."""
    return [""] + sorted(d for d in os.listdir(ui) if os.path.isfile(os.path.join(ui, d, "index.html")))


def language_of(places):
    """The place in the person's language, when there is one."""
    for name in QLocale.system().uiLanguages():
        for code in (name, name.split("-")[0]):
            if code in places:
                return code
            if code == "en":
                return ""
    return ""


def wanted():
    """What the command line asks for, as the page understands it."""
    p = argparse.ArgumentParser(prog=APP_ID, description=f"The {NAME}: say what you feel and hear it.")
    g = p.add_mutually_exclusive_group()
    g.add_argument("--play", metavar="WORDS", help='play what the words ask for ("" = for this hour)')
    g.add_argument("--make", metavar="WORDS", help='make a track: "Moonlight as deep house", "something dark"')
    g.add_argument("--change", metavar="WORDS", help='change what plays: "add drum and bass beats"')
    g.add_argument("--pause", action="store_true")
    g.add_argument("--resume", action="store_true")
    a = p.parse_args()
    if a.play is not None:
        return {"do": "play", "words": a.play}
    if a.make is not None:
        return {"do": "make", "words": a.make}
    if a.change is not None:
        return {"do": "change", "words": a.change}
    return {"do": "pause"} if a.pause else {"do": "resume"} if a.resume else {}


def keep(download):
    """A piece made here goes where downloads go; Qt numbers a name that is taken."""
    where = QStandardPaths.writableLocation(QStandardPaths.StandardLocation.DownloadLocation)
    os.makedirs(where, exist_ok=True)
    download.setDownloadDirectory(where)
    download.accept()


def already_open(ask):
    s = QLocalSocket()
    s.connectToServer(APP_ID)
    if not s.waitForConnected(300):
        return False
    s.write(json.dumps(ask).encode() + b"\n")
    s.waitForBytesWritten(300)
    s.waitForDisconnected(1000)  # it has read it
    return True


def main():
    first = wanted()
    ui = os.environ.get("TLONIX_MUSIC_UI") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "ui")
    QApplication.setDesktopFileName(APP_ID)
    app = QApplication(sys.argv[:1] + ["--name", APP_ID])
    app.setApplicationName(APP_ID)
    app.setApplicationDisplayName(NAME)
    app.setWindowIcon(QIcon.fromTheme("tlonix-music"))
    if already_open(first):
        return 0
    if first.get("do") == "pause":
        return 0  # nothing is open, so nothing plays
    QLocalServer.removeServer(APP_ID)
    door = QLocalServer()
    door.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)
    door.listen(APP_ID)

    port = music_server.serve(ui, os.path.join(folder("XDG_DATA_HOME", "~/.local/share"), "recordings"), PORT)
    state = folder("XDG_STATE_HOME", "~/.local/state")
    profile = QWebEngineProfile(APP_ID)
    profile.setPersistentStoragePath(os.path.join(state, "web"))
    profile.setCachePath(os.path.join(state, "cache"))
    profile.downloadRequested.connect(keep)
    places = places_of(ui)
    win = Window(profile, QUrl(f"http://127.0.0.1:{port}/{language_of(places)}"), places)

    def knock():
        s = door.nextPendingConnection()

        def read():
            if not s.canReadLine():
                return
            ask = json.loads(bytes(s.readLine()))
            s.disconnectFromServer()
            win.ask(ask)
            if ask.get("do") != "pause":
                win.front()

        s.disconnected.connect(s.deleteLater)
        s.readyRead.connect(read)
        read()

    door.newConnection.connect(knock)

    def once(ok):
        win.loadFinished.disconnect(once)
        win.ask(first or plays_already())

    win.loadFinished.connect(once)
    win.show()
    code = app.exec()
    win.setPage(None)  # before its profile, or Qt complains
    return code


if __name__ == "__main__":
    sys.exit(main())
