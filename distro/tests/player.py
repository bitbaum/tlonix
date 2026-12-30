"""A program that plays something, as the desktop sees one (MPRIS), without sound.

Used by the desktop test. What it is told is written to the file given, one
word a line: PlayPause, Next, Previous, Raise. With a name as well it goes by
that name and cannot be asked to come forward, like a program in a web engine.
"""
import asyncio
import sys

from dbus_next import PropertyAccess, Variant
from dbus_next.aio import MessageBus
from dbus_next.service import ServiceInterface, dbus_property, method

PIECES = [("Clair de lune", "Claude Debussy"), ("Gymnopedie No. 1", "Erik Satie"), ("Moro, lasso", "Carlo Gesualdo")]
READ = PropertyAccess.READ


NAME = sys.argv[2] if len(sys.argv) > 2 else ""


def heard(word):
    with open(sys.argv[1], "a") as out:
        out.write(word + "\n")


class Root(ServiceInterface):
    def __init__(self):
        super().__init__("org.mpris.MediaPlayer2")

    @method()
    def Raise(self):
        heard("Raise")

    @method()
    def Quit(self):
        pass

    @dbus_property(access=READ)
    def CanQuit(self) -> "b":
        return False

    @dbus_property(access=READ)
    def CanRaise(self) -> "b":
        return not NAME

    @dbus_property(access=READ)
    def HasTrackList(self) -> "b":
        return False

    @dbus_property(access=READ)
    def Identity(self) -> "s":
        return NAME or "A player"

    @dbus_property(access=READ)
    def SupportedUriSchemes(self) -> "as":
        return []

    @dbus_property(access=READ)
    def SupportedMimeTypes(self) -> "as":
        return []


class Player(ServiceInterface):
    def __init__(self):
        super().__init__("org.mpris.MediaPlayer2.Player")
        self.on, self.n = True, 0

    def say(self, word):
        heard(word)
        self.emit_properties_changed({"PlaybackStatus": self.PlaybackStatus, "Metadata": self.Metadata})

    @method()
    def PlayPause(self):
        self.on = not self.on
        self.say("PlayPause")

    @method()
    def Play(self):
        self.on = True
        self.say("Play")

    @method()
    def Pause(self):
        self.on = False
        self.say("Pause")

    @method()
    def Stop(self):
        pass

    @method()
    def Next(self):
        self.n = (self.n + 1) % len(PIECES)
        self.say("Next")

    @method()
    def Previous(self):
        self.n = (self.n - 1) % len(PIECES)
        self.say("Previous")

    @method()
    def Seek(self, by: "x"):
        pass

    @method()
    def SetPosition(self, track: "o", to: "x"):
        pass

    @dbus_property(access=READ)
    def PlaybackStatus(self) -> "s":
        return "Playing" if self.on else "Paused"

    @dbus_property(access=READ)
    def Metadata(self) -> "a{sv}":
        title, by = PIECES[self.n]
        return {
            "mpris:trackid": Variant("o", f"/track/{self.n}"),
            "mpris:length": Variant("x", 304_000_000),
            "xesam:title": Variant("s", title),
            "xesam:artist": Variant("as", [by]),
        }

    @dbus_property(access=READ)
    def Position(self) -> "x":
        return 97_000_000

    @dbus_property(access=READ)
    def Rate(self) -> "d":
        return 1.0

    @dbus_property(access=READ)
    def MinimumRate(self) -> "d":
        return 1.0

    @dbus_property(access=READ)
    def MaximumRate(self) -> "d":
        return 1.0

    @dbus_property(access=READ)
    def Volume(self) -> "d":
        return 1.0

    @dbus_property(access=READ)
    def CanGoNext(self) -> "b":
        return True

    @dbus_property(access=READ)
    def CanGoPrevious(self) -> "b":
        return True

    @dbus_property(access=READ)
    def CanPlay(self) -> "b":
        return True

    @dbus_property(access=READ)
    def CanPause(self) -> "b":
        return True

    @dbus_property(access=READ)
    def CanSeek(self) -> "b":
        return True

    @dbus_property(access=READ)
    def CanControl(self) -> "b":
        return True


async def main():
    bus = await MessageBus().connect()
    bus.export("/org/mpris/MediaPlayer2", Root())
    bus.export("/org/mpris/MediaPlayer2", Player())
    await bus.request_name("org.mpris.MediaPlayer2.tlonixtest")
    await bus.wait_for_disconnect()


asyncio.run(main())
