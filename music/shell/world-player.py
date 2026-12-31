"""The World's music, without a window.

    tlonix-world-music            plays: goes on where it was paused, or begins with what suits the World and the hour
    tlonix-world-music toggle     pauses, or plays
    tlonix-world-music pause | next | stop

A small program of its own: no window and no browser in it. It plays Klangy's
recordings, from Klangy's own folder on this computer (music_server.py; what is
not there yet is fetched once and kept). The desktop sees it as it sees every
player (MPRIS), so the bar, the media keys and the locked screen work it.

Paused for ten minutes it ends, remembering the piece and the second; the next
start goes on from there. Klangy's window, opened meanwhile, asks for both and
takes over (music-shell.py).

What is played: data/by-hour.json of Klangy's release, for each World and part
of the day the pieces in a good order; the first one not heard lately. A
release without it: the catalogue in its own order, by its moods.
"""
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

os.environ.setdefault("QT_FFMPEG_DECODING_HW_DEVICE_TYPES", ",")  # sound only: no graphics driver is asked for anything

from PyQt6.QtCore import QCoreApplication, QLoggingCategory, QMetaType, QObject, QProcess, QTimer, QUrl, pyqtClassInfo, pyqtProperty, pyqtSlot
from PyQt6.QtDBus import QDBusAbstractAdaptor, QDBusArgument, QDBusConnection, QDBusMessage, QDBusObjectPath
from PyQt6.QtMultimedia import QAudioOutput, QMediaPlayer

import music_server

SERVICE = "org.mpris.MediaPlayer2.tlonix_world"
PATH = "/org/mpris/MediaPlayer2"
ROOT = "org.mpris.MediaPlayer2"
PLAYER = "org.mpris.MediaPlayer2.Player"
REST = 10 * 60 * 1000  # paused this long, the program ends
HEARD = 40  # so many pieces pass before one comes again
MOODS = {"night": ["Night", "Deep"], "evening": ["Deep", "Night"], "morning": ["Morning"], "day": ["Morning", "Rain"]}
LOUD = {"Techno", "House", "Drum & Bass", "Dubstep"}  # to dance to, not to work by


def part_of_day(hour):
    return "night" if hour >= 22 or hour < 6 else "morning" if hour < 12 else "day" if hour < 18 else "evening"


def shown_world(settings):
    """The World on the desktop, as the wallpaper writes it down (sky, main.qml: Shown)."""
    try:
        with open(settings, encoding="utf-8") as f:
            part = re.search(r"^\[Containments\]\[\d+\]\[Wallpaper\]\[com\.tlonix\.sky\]\[General\]\n((?:[^\[\n].*\n|\n)*?)Shown=([a-z0-9-]+)$", f.read() + "\n", re.M)
        return part[2] if part else ""
    except OSError:
        return ""


def order_for(tracks, by_hour, world, part):
    """The ids that suit, best first; only ones the catalogue has."""
    known = {t["id"] for t in tracks}
    for lists in (by_hour.get("worlds", {}).get(world), by_hour.get("any")):
        if ids := [i for i in (lists or {}).get(part, []) if i in known]:
            return ids
    calm = [t for t in tracks if not t.get("vocals") and not LOUD & set(t.get("genres", []))]
    return [t["id"] for m in MOODS[part] for t in calm if t.get("mood") == m] or [t["id"] for t in tracks]


def choose(order, heard, here=None):
    """The first not heard lately, else the one heard longest ago; with `here`, only from what is on this computer."""
    last = {i: n for n, i in enumerate(heard[-HEARD:])}
    return min((i for i in order if here is None or i in here), key=lambda i: last.get(i, -1), default=None)


def without_a_network(order, tracks, heard, here):
    """From what is on this computer, what suits; but not the piece that just played while there is another one here."""
    suits = choose(order, heard, here)
    return suits if suits and suits not in heard[-1:] else choose(tracks, heard, here)


def read(path, otherwise):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return otherwise


class Player(QObject):
    def __init__(self, ui, store, state, settings):
        super().__init__()
        self.music = music_server.Music(ui, store)
        self.tracks = {t["id"]: t for t in read(os.path.join(ui, "data", "music.json"), {})["tracks"]}
        self.by_hour = read(os.path.join(ui, "data", "by-hour.json"), {})
        self.state, self.settings = state, settings
        kept = read(state, {})
        self.heard = [i for i in kept.get("heard", []) if i in self.tracks]
        self.id, self.at = (kept.get("id") if kept.get("id") in self.tracks else None), int(kept.get("at") or 0)
        self.port, self.offline, self.begun, self.wanted, self.told = None, 0, False, False, None
        self.out = QAudioOutput(self)
        self.sound = QMediaPlayer(self)
        self.sound.setAudioOutput(self.out)
        self.sound.mediaStatusChanged.connect(self.status)
        self.sound.errorOccurred.connect(lambda *_: QTimer.singleShot(0, self.missing))
        self.sound.playbackStateChanged.connect(lambda *_: self.tell())
        self.sound.durationChanged.connect(lambda *_: self.tell())
        self.rest = QTimer(self, singleShot=True, interval=REST, timeout=self.stop)
        self.ahead = QTimer(self, singleShot=True, interval=20_000, timeout=self.fetch_next)
        self.following = None
        Root(self)
        Hand(self)

    # -- what comes ------------------------------------------------------------
    def here(self):
        return {i for i in self.tracks if os.path.exists(os.path.join(self.music.store, i + ".mp3"))}

    def pick(self, only_here=False):
        order = order_for(list(self.tracks.values()), self.by_hour, shown_world(self.settings), part_of_day(time.localtime().tm_hour))
        heard = self.heard + ([self.id] if self.id else [])
        if only_here or time.monotonic() < self.offline:
            return without_a_network(order, list(self.tracks), heard, self.here())
        return choose(order, heard)

    def fetch_next(self):
        """The next piece is on this computer before this one ends: no gap, and none is lost without a network."""
        self.following = self.pick()
        if self.following:
            self.music.recording(self.following)

    def address(self, name):
        r = self.music.recording(name)
        if isinstance(r, str):
            return QUrl.fromLocalFile(r)
        if self.port is None:
            self.port = music_server.listen(self.music, 0)
        return QUrl(f"http://127.0.0.1:{self.port}/audio/{name}.mp3")

    def begin(self, name, at=0):
        if name is None:
            print("[world music] nothing to play: no recording is on this computer, and the site did not answer", file=sys.stderr, flush=True)
            return self.end(1)
        self.id, self.at, self.begun, self.wanted, self.following = name, at, False, True, None
        self.sound.setSource(self.address(name))
        self.sound.play()
        self.rest.stop()
        self.ahead.start()
        self.keep()
        self.tell()

    def status(self, status):
        if status in (QMediaPlayer.MediaStatus.LoadedMedia, QMediaPlayer.MediaStatus.BufferedMedia) and not self.begun:
            self.begun = True
            if self.at:
                self.sound.setPosition(self.at)
        elif status == QMediaPlayer.MediaStatus.EndOfMedia:
            QTimer.singleShot(0, self.next)

    def missing(self):
        """It could not be fetched, or not be played: go on with what is here, and ask the network again in ten minutes."""
        if not self.wanted:
            return
        lost, self.offline = self.id, time.monotonic() + 600
        self.heard.append(lost)
        self.id = None
        self.begin(self.pick(only_here=True))

    # -- what the hand does ------------------------------------------------------
    def play(self):
        self.wanted = True
        self.rest.stop()
        if self.sound.source().isEmpty():
            self.begin(self.id or self.pick(), self.at if self.id else 0)
        else:
            self.sound.play()

    def pause(self):
        self.wanted = False
        self.sound.pause()
        self.keep()
        self.rest.start()

    def toggle(self):
        self.pause() if self.playing() else self.play()

    def next(self):
        if self.id:
            self.heard = (self.heard + [self.id])[-3 * HEARD:]
        following, self.id = self.following, None
        self.begin(following or self.pick())

    def previous(self):
        if self.sound.position() > 5000 or not self.heard:
            self.sound.setPosition(0)
            self.moved()
        else:
            self.begin(self.heard.pop())

    def stop(self):
        self.keep()
        self.end(0)

    def end(self, code):
        self.wanted = False
        self.sound.stop()
        QCoreApplication.exit(code)

    def keep(self):
        at = self.sound.position() if self.begun else self.at
        os.makedirs(os.path.dirname(self.state), exist_ok=True)
        with open(self.state + ".new", "w", encoding="utf-8") as f:
            json.dump({"id": self.id, "at": at, "heard": self.heard}, f)
        os.replace(self.state + ".new", self.state)

    # -- what the desktop is told --------------------------------------------------
    def playing(self):
        return self.sound.playbackState() == QMediaPlayer.PlaybackState.PlayingState

    def about(self):
        t = self.tracks.get(self.id)
        if not t:
            return {}
        by = [n for n in (t.get("composer"), t.get("performer")) if n]
        said = {
            "mpris:trackid": QDBusObjectPath("/com/tlonix/world/" + re.sub(r"[^A-Za-z0-9_]", "_", self.id)),
            "xesam:title": t["title"], "xesam:artist": names(dict.fromkeys(by)), "tlonix:id": self.id,
        }
        if (t.get("licence") or {}).get("id"):
            said["xesam:comment"] = names([t["licence"]["id"]])
        length = self.sound.duration() if self.sound.duration() > 0 else int(t.get("seconds", 0)) * 1000
        return {**said, "mpris:length": long(length * 1000)}

    def tell(self):
        now = {"PlaybackStatus": "Playing" if self.playing() else "Paused", "Metadata": self.about(), "CanGoPrevious": True}
        seen = (now["PlaybackStatus"], self.id, self.sound.duration())
        if seen == self.told:
            return
        self.told = seen
        m = QDBusMessage.createSignal(PATH, "org.freedesktop.DBus.Properties", "PropertiesChanged")
        m.setArguments([PLAYER, now, names([])])
        QDBusConnection.sessionBus().send(m)

    def moved(self):
        m = QDBusMessage.createSignal(PATH, PLAYER, "Seeked")
        m.setArguments([long(self.sound.position() * 1000)])
        QDBusConnection.sessionBus().send(m)


def long(n):
    """MPRIS counts in 64 bits, whatever the number."""
    return QDBusArgument(int(n), QMetaType.Type.LongLong.value)


def names(them):
    """A list of words as MPRIS wants it ("as"); a plain list goes out as a list of anything, and the bar shows no name."""
    return QDBusArgument(list(them), QMetaType.Type.QStringList.value)


@pyqtClassInfo("D-Bus Interface", ROOT)
class Root(QDBusAbstractAdaptor):
    CanQuit = pyqtProperty(bool, lambda s: True)
    CanRaise = pyqtProperty(bool, lambda s: True)
    HasTrackList = pyqtProperty(bool, lambda s: False)
    Identity = pyqtProperty(str, lambda s: "Klangy")
    DesktopEntry = pyqtProperty(str, lambda s: "tlonix-music")
    SupportedUriSchemes = pyqtProperty("QStringList", lambda s: [])
    SupportedMimeTypes = pyqtProperty("QStringList", lambda s: [])

    @pyqtSlot()
    def Raise(self):
        """Klangy itself, on its own: it stays when this program ends."""
        QProcess.startDetached("systemd-run", ["--user", "--collect", "--quiet", "tlonix-music"])

    @pyqtSlot()
    def Quit(self):
        self.parent().stop()


@pyqtClassInfo("D-Bus Interface", PLAYER)
class Hand(QDBusAbstractAdaptor):
    PlaybackStatus = pyqtProperty(str, lambda s: "Playing" if s.parent().playing() else "Paused")
    Metadata = pyqtProperty("QVariantMap", lambda s: s.parent().about())
    Position = pyqtProperty("qlonglong", lambda s: s.parent().sound.position() * 1000)
    Rate = pyqtProperty(float, lambda s: 1.0)
    MinimumRate = pyqtProperty(float, lambda s: 1.0)
    MaximumRate = pyqtProperty(float, lambda s: 1.0)
    CanGoNext = pyqtProperty(bool, lambda s: True)
    CanGoPrevious = pyqtProperty(bool, lambda s: True)
    CanPlay = pyqtProperty(bool, lambda s: True)
    CanPause = pyqtProperty(bool, lambda s: True)
    CanSeek = pyqtProperty(bool, lambda s: True)
    CanControl = pyqtProperty(bool, lambda s: True)

    def volume(self):
        return float(self.parent().out.volume())

    def set_volume(self, v):
        self.parent().out.setVolume(max(0.0, min(1.0, v)))

    Volume = pyqtProperty(float, volume, set_volume)

    Play = pyqtSlot(name="Play")(lambda s: s.parent().play())
    Pause = pyqtSlot(name="Pause")(lambda s: s.parent().pause())
    PlayPause = pyqtSlot(name="PlayPause")(lambda s: s.parent().toggle())
    Stop = pyqtSlot(name="Stop")(lambda s: s.parent().stop())
    Next = pyqtSlot(name="Next")(lambda s: s.parent().next())
    Previous = pyqtSlot(name="Previous")(lambda s: s.parent().previous())

    @pyqtSlot("qlonglong")
    def Seek(self, by):
        p = self.parent()
        p.sound.setPosition(max(0, p.sound.position() + by // 1000))
        p.moved()

    @pyqtSlot(QDBusObjectPath, "qlonglong")
    def SetPosition(self, track, at):
        p = self.parent()
        if track.path() == p.about().get("mpris:trackid", QDBusObjectPath("/")).path():
            p.sound.setPosition(at // 1000)
            p.moved()


def folder(variable, fallback):
    return os.path.join(os.environ.get(variable) or os.path.expanduser(fallback), "tlonix-music")


def main():
    ask = sys.argv[1] if len(sys.argv) > 1 else "play"
    calls = {"play": "Play", "toggle": "PlayPause", "pause": "Pause", "next": "Next", "stop": "Stop"}
    if ask not in calls or len(sys.argv) > 2:
        print(__doc__.split("\n\n")[1], file=sys.stderr)
        return 2
    app = QCoreApplication(sys.argv[:1])
    app.setApplicationName("tlonix-world-music")
    QLoggingCategory.setFilterRules("qt.multimedia.*=false")  # a description of every recording, into the journal
    if not QMediaPlayer().isAvailable():  # without it every piece would stand still at its first second
        print("[world music] Qt's sound plugins are not here", file=sys.stderr)
        return 1
    bus = QDBusConnection.sessionBus()
    if not bus.isConnected():
        print("[world music] no session bus: the desktop could not pause it", file=sys.stderr)
        return 1
    if not bus.registerService(SERVICE):  # it plays already: the wish goes there
        answer = bus.call(QDBusMessage.createMethodCall(SERVICE, PATH, PLAYER, calls[ask]))
        if answer.type() == QDBusMessage.MessageType.ErrorMessage:
            print(f"[world music] {answer.errorMessage()}", file=sys.stderr)
            return 1
        return 0
    if ask in ("pause", "stop"):
        return 0  # nothing plays
    ui = os.environ.get("TLONIX_MUSIC_UI") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "ui")
    player = Player(
        ui, os.path.join(folder("XDG_DATA_HOME", "~/.local/share"), "recordings"),
        os.path.join(folder("XDG_STATE_HOME", "~/.local/state"), "world.json"),
        os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "plasma-com.tlonix.shell-appletsrc"),
    )
    bus.registerObject(PATH, player, QDBusConnection.RegisterOption.ExportAdaptors)
    QTimer.singleShot(0, player.next if ask == "next" else player.play)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
