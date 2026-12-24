"""Virgil's own desktop: a KWin that draws into memory, a browser, his hands and
his eyes. Runs inside the box that server/desk.mjs builds. One JSON line in is
one thing to do, one JSON line out is its answer:

  {"open": "https://…"}      shows an address
  {"do": [["move",x,y], …]}  mouse and keyboard, as hands.c reads them
  {"look": true}             a picture, once nothing moves any more
"""
import base64
import json
import os
import subprocess
import sys
import threading
import time

from PyQt6.QtCore import QBuffer, QCoreApplication, QIODevice
from PyQt6.QtDBus import QDBusConnection, QDBusMessage, QDBusUnixFileDescriptor
from PyQt6.QtGui import QImage

KWIN, HANDS, BROWSER, HOME, WIDTH, HEIGHT = sys.argv[1:7]
RUN = os.environ["XDG_RUNTIME_DIR"]
PROFILE = f"{HOME}/browser"
STILL = 0.25  # seconds between two pictures that must be alike
LONGEST = 4  # seconds: a film never stands still
COMES = 25  # seconds until a browser must have shown something

QUIET = """user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("browser.startup.page", 0);
user_pref("browser.newtabpage.enabled", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("signon.rememberSignons", false);
user_pref("browser.download.useDownloadDir", true);
user_pref("media.volume_scale", "0.0");
user_pref("media.peerconnection.enabled", false);
user_pref("network.proxy.type", 1);
user_pref("network.proxy.socks", "file:///run/door/socks");
user_pref("network.proxy.socks_version", 5);
user_pref("network.proxy.socks5_remote_dns", true);
user_pref("network.proxy.socks_remote_dns", true);
user_pref("network.proxy.allow_hijacking_localhost", true);
user_pref("network.proxy.no_proxies_on", "");
user_pref("network.proxy.failover_direct", false);
user_pref("network.trr.mode", 5);
"""


def ended(p, what):
    if p.poll() is not None:
        raise RuntimeError(f"{what} ended ({p.returncode})")


class Desk:
    def __init__(self):
        os.makedirs(f"{HOME}/.config", exist_ok=True)
        os.makedirs(PROFILE, exist_ok=True)
        # A key held a little long on a busy computer must not write "55555".
        with open(f"{HOME}/.config/kcminputrc", "w") as f:
            f.write("[Keyboard]\nKeyRepeat=nothing\n")
        with open(f"{PROFILE}/user.js", "w") as f:
            f.write(QUIET)
        env = {**os.environ, "KWIN_WAYLAND_NO_PERMISSION_CHECKS": "1", "KWIN_SCREENSHOT_NO_PERMISSION_CHECKS": "1"}
        self.kwin = subprocess.Popen(
            [KWIN, "--virtual", "--width", WIDTH, "--height", HEIGHT, "--no-lockscreen", "--no-global-shortcuts", "--socket", "virgil"],
            env=env, stdin=subprocess.DEVNULL, stdout=sys.stderr)
        for _ in range(100):
            if os.path.exists(f"{RUN}/virgil"):
                break
            ended(self.kwin, "the desktop")
            time.sleep(0.1)
        else:
            raise RuntimeError("the desktop did not start")
        self.env = {**os.environ, "WAYLAND_DISPLAY": "virgil", "MOZ_ENABLE_WAYLAND": "1", "QT_QPA_PLATFORM": "wayland"}
        # Before any program: one that starts without a mouse misses the first click.
        self.hands = subprocess.Popen([HANDS], env=self.env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.do([["wait", 0]])
        self.browser = None
        self.bus = QDBusConnection.sessionBus()

    def do(self, moves):
        for m in moves:
            self.hands.stdin.write(" ".join(str(x) for x in m) + "\n")
            self.hands.stdin.flush()
            if self.hands.stdout.readline().strip() != "ok":
                raise RuntimeError("the desktop takes no mouse and keyboard")
        return {}

    def open(self, url):
        p = subprocess.Popen([BROWSER, "--profile", PROFILE, url], env=self.env, stdin=subprocess.DEVNULL, stdout=sys.stderr)
        if self.browser is None or self.browser.poll() is not None:
            self.browser = p
        return {}

    def picture(self):
        r, w = os.pipe()
        parts = []

        def read():
            while part := os.read(r, 1 << 20):
                parts.append(part)
            os.close(r)

        t = threading.Thread(target=read, daemon=True)
        t.start()
        m = QDBusMessage.createMethodCall("org.kde.KWin", "/org/kde/KWin/ScreenShot2", "org.kde.KWin.ScreenShot2", "CaptureActiveScreen")
        m.setArguments([{}, QDBusUnixFileDescriptor(w)])
        os.close(w)
        a = self.bus.call(m)
        m.setArguments([])  # its copy of the pipe goes, or the reading never ends
        del m
        if a.errorMessage():
            raise RuntimeError(f"no picture: {a.errorMessage()}")
        t.join(5)
        v = a.arguments()[0]
        data = b"".join(parts)
        if len(data) < v["stride"] * v["height"]:
            raise RuntimeError("the picture was not whole")
        return data, v

    def look(self):
        start = time.monotonic()
        data, v = self.picture()
        # One colour all over is the bare desktop: the browser is still coming.
        while self.browser is not None and data == data[:4] * (len(data) // 4):
            ended(self.browser, "the browser")
            if time.monotonic() - start > COMES:
                raise RuntimeError("the browser shows nothing")
            time.sleep(STILL)
            data, v = self.picture()
        start = time.monotonic()
        still = False
        while not still and time.monotonic() - start < LONGEST:
            time.sleep(STILL)
            again, v = self.picture()
            still, data = again == data, again
        b = QBuffer()
        b.open(QIODevice.OpenModeFlag.WriteOnly)
        QImage(data, v["width"], v["height"], v["stride"], QImage.Format(v["format"])).save(b, "PNG")
        return {"png": base64.b64encode(bytes(b.data())).decode(), "still": still}


def say(what):
    sys.stdout.write(json.dumps(what) + "\n")
    sys.stdout.flush()


app = QCoreApplication([])
try:
    desk = Desk()
except Exception as e:
    say({"error": str(e)})
    os._exit(1)
say({"ready": True})
for line in sys.stdin:
    try:
        ask = json.loads(line)
        ended(desk.kwin, "the desktop")
        say(desk.open(ask["open"]) if "open" in ask else desk.do(ask["do"]) if "do" in ask else desk.look())
    except Exception as e:
        say({"error": str(e)})
os._exit(0)
