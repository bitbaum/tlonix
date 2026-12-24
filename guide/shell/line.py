"""The line: Virgil's words on the screen while you speak to him.

The guide service starts it and writes one JSON object for each change on its
stdin; what is in it replaces what was there:

  show      whether anything is on the screen
  words     what was said; tone: "wait", "grey" (may still change),
            "white" (heard) or "gold" (it is so)
  so        how many of its letters, from the start, are so already (gold)
  note      one smaller line below
  level     how loud the microphone is, 0 to 1
  hold      keep the keyboard (while the key is held down, see Line.qml)
  thinking  the words are being read

It answers "cancel" when Esc is pressed while it holds the keyboard. It has no
web engine, no network and no microphone, and ends with the service.
"""

import json
import math
import os
import sys

os.environ.setdefault("QT_QPA_PLATFORM", "wayland")

from PyQt6.QtCore import QObject, QSettings, QSocketNotifier, QStandardPaths, QTimer, QUrl, pyqtSlot  # noqa: E402
from PyQt6.QtGui import QFontDatabase, QGuiApplication, QImage, qRgba  # noqa: E402
from PyQt6.QtQml import QQmlApplicationEngine  # noqa: E402
from PyQt6.QtQuick import QQuickImageProvider  # noqa: E402

KNOWN = {"show": bool, "words": str, "tone": str, "note": str, "so": int, "level": (int, float), "hold": bool, "thinking": bool}
SILENT_MS = 90_000  # a service that says nothing for so long has forgotten us
EDGE = 110


class Pool(QQuickImageProvider):
    """The dark behind the words, soft at the edge: one small picture, stretched."""

    def __init__(self):
        super().__init__(QQuickImageProvider.ImageType.Image)
        side = 2 * EDGE + 1
        self.image = QImage(side, side, QImage.Format.Format_ARGB32)
        for y in range(EDGE + 1):
            for x in range(EDGE + 1):
                far = min(1.0, math.hypot(x - EDGE, y - EDGE) / EDGE)
                dark = qRgba(4, 4, 5, round(247 * (1 - far * far * (3 - 2 * far))))
                for a in (x, side - 1 - x):
                    for b in (y, side - 1 - y):
                        self.image.setPixel(a, b, dark)

    def requestImage(self, _id, _size):
        return self.image, self.image.size()


class Back(QObject):
    @pyqtSlot()
    def cancel(self):
        print("cancel", flush=True)


def still():
    """The person asked the desktop for no motion."""
    f = QStandardPaths.locate(QStandardPaths.StandardLocation.GenericConfigLocation, "kdeglobals")
    s = QSettings(f, QSettings.Format.IniFormat)
    try:
        return float(s.value("KDE/AnimationDurationFactor", 1)) == 0
    except (TypeError, ValueError):
        return False


def main():
    app = QGuiApplication(sys.argv)
    app.setDesktopFileName("tlonix-guide")
    app.setQuitOnLastWindowClosed(False)
    fonts = os.environ.get("TLONIX_LINE_FONTS")
    for name in ("Cormorant-Medium.otf", "Cormorant-MediumItalic.otf") if fonts else ():
        QFontDatabase.addApplicationFont(os.path.join(fonts, name))
    engine = QQmlApplicationEngine()
    engine.addImageProvider("line", Pool())
    back = Back()
    context = engine.rootContext()
    context.setContextProperty("back", back)
    engine.load(QUrl.fromLocalFile(os.path.join(os.path.dirname(os.path.abspath(__file__)), "Line.qml")))
    if not engine.rootObjects():
        return 1
    line = engine.rootObjects()[0]

    forgotten = QTimer(singleShot=True, interval=SILENT_MS)
    forgotten.timeout.connect(lambda: (line.setProperty("show", False), line.setProperty("hold", False)))
    left = b""

    def read():
        nonlocal left
        got = os.read(0, 1 << 16)
        if not got:
            return app.quit()
        *lines, left = (left + got).split(b"\n")
        for one in lines:
            try:
                what = json.loads(one)
            except ValueError:
                continue
            if what.get("show"):
                line.setProperty("still", still())
                line.setProperty("grown", max(0.8, app.font().pointSizeF() / 10))
            for key, value in what.items():
                if key in KNOWN and isinstance(value, KNOWN[key]):
                    line.setProperty(key, value)
        forgotten.start()

    heard = QSocketNotifier(0, QSocketNotifier.Type.Read)
    heard.activated.connect(read)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
