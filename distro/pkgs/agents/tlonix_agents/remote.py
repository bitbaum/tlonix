"""Steering this computer from your page on tlonix.com, if you want that.

    tlonix account steer on     says what that allows, and asks
    tlonix account steer off    and it is over, here and there

Nothing connects to this computer: while you are logged in it asks the website
whether you want something, and the website keeps that question open. What can
be asked for is the list below and nothing else, whatever the website says: no
command, no file, no picture of the screen, no words for Virgil. An app is
only put forward, and the yes is given here. Everything done is said on the
screen, so nobody steers it unseen.
"""

import re
import subprocess
import sys
import time

from . import account, look, mcp, virgil

HOLD = 40  # (the website answers within 25 seconds)
MOST_AT_ONCE = 5


class No(Exception):
    """This computer does not do that."""


def _run(*command):
    r = subprocess.run(command, capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
    if r.returncode:
        raise OSError(r.stderr.strip()[:200] or command[0])
    return r.stdout


def _tell(title, text):
    """A line on the screen. Without a desktop that shows it, the wish is done all the same."""
    try:
        _run("busctl", "--user", "call", "org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify",
             "susssasa{sv}i", "Tlonix", "0", "tlonix", title, text, "0", "0", "8000")
    except (OSError, subprocess.TimeoutExpired):
        pass


def _app(name):
    r = mcp.propose({"kind": "install", "value": name})
    return "asking", f"{r.get('proposed') or name}: Virgil builds it and asks you."


def _world(name):
    _run(account.cli(), "world", "set", name)
    return "done", "Another World."


def _music(what):
    member = {"toggle": "PlayPause", "next": "Next", "previous": "Previous"}[what]
    names = [n.get("name", "") for n in look._bus("list") or []]
    players = [n for n in names if n.startswith("org.mpris.MediaPlayer2.") and not n.endswith(".playerctld")]
    # The one that plays, or else the first there is.
    playing = [n for n in players if (look._bus("get-property", n, "/org/mpris/MediaPlayer2", "org.mpris.MediaPlayer2.Player", "PlaybackStatus") or {}).get("data") == "Playing"]
    if not players:
        raise No("nothing here plays music now")
    _run("busctl", "--user", "call", (playing or players)[0], "/org/mpris/MediaPlayer2", "org.mpris.MediaPlayer2.Player", member)
    return "done", {"toggle": "Play or pause.", "next": "The next song.", "previous": "The song before."}[what]


def _volume(number):
    _run("wpctl", "set-volume", "@DEFAULT_AUDIO_SINK@", f"{int(number) / 100:.2f}")
    return "done", f"The volume is {int(number)}%."


def _lock(_):
    # (By the desktop: a service has no session of its own that loginctl could mean.)
    _run("busctl", "--user", "call", "org.freedesktop.ScreenSaver", "/ScreenSaver", "org.freedesktop.ScreenSaver", "Lock")
    return "done", "Locked."


def _find(_):
    try:
        _run("canberra-gtk-play", "-i", "phone-incoming-call")
    except (OSError, subprocess.TimeoutExpired):
        pass  # (then the line on the screen has to do)
    return "done", "Here I am. You asked where this computer is."


# What may be asked: (what a value looks like, how the person is told of it, what is done).
MAY = {
    "app": (r"[A-Za-z0-9][A-Za-z0-9._+-]{0,63}", "put an app forward; Virgil asks you here before anything changes", _app),
    "world": (r"[a-z][a-z0-9-]{0,31}", "change the World on the desktop", _world),
    "music": (r"toggle|next|previous", "play, pause and skip music", _music),
    "volume": (r"100|[1-9]?[0-9]", "set the volume", _volume),
    "lock": (r"", "lock the screen (never unlock it)", _lock),
    "find": (r"", "make it say where it is: a sound, and a line on the screen", _find),
}


def fulfil(wish, allowed):
    """One wish from the website: what came of it, in one of four words."""
    what, value = wish.get("what"), wish.get("value")
    if what not in allowed or what not in MAY or not isinstance(value, str) or not re.fullmatch(MAY[what][0], value):
        return "refused"
    try:
        answer, text = MAY[what][2](value)
    except No as e:
        _tell("From your page on tlonix.com", f"That was not possible: {e}.")
        return "failed"
    except (mcp.Failed, virgil.Refused, virgil.NotRunning, OSError, subprocess.TimeoutExpired) as e:
        print(virgil.plain(f"{what}: {e}"), flush=True)
        return "failed"
    _tell("From your page on tlonix.com", virgil.plain(text))
    print(virgil.plain(f"{what} {value}: {answer}"), flush=True)
    return answer


def _allowed(k):
    return [w for w in (k or {}).get("steer") or [] if w in MAY]


def listen():
    """What the service runs while somebody is logged in."""
    answers, pause = [], 1
    while True:
        k = account.kept()
        if not _allowed(k):
            return 0
        began = time.monotonic()
        try:
            status, out = account.with_key("POST", "/api/computers/listen", {"allows": _allowed(k), "answers": answers}, timeout=HOLD)
            if status != 200 or not isinstance(out.get("wishes"), list):
                raise account.Trouble(f"tlonix.com answered {out.get('error') or status}")
        except account.Unlinked as e:
            print(e)
            return 0
        except account.Trouble as e:
            print(e, flush=True)
            time.sleep(account.PAUSE * pause)
            pause = min(pause * 2, 100)
            continue
        pause = 1
        wishes = [w for w in out["wishes"][:MOST_AT_ONCE] if isinstance(w, dict) and isinstance(w.get("id"), str)]
        # (It may have been switched off here while the question was open.)
        allowed = _allowed(account.kept())
        answers = [{"id": w["id"], "answer": fulfil(w, allowed)} for w in wishes]
        # A website that answers at once with nothing is not asked in a circle.
        if not wishes and time.monotonic() - began < account.PAUSE:
            time.sleep(account.PAUSE)


def _service(what):
    try:
        _run("systemctl", "--user", what, "tlonix-account-listen.service")
        return True
    except (OSError, subprocess.TimeoutExpired):
        return False


def steer(words):
    k = account.linked()
    if not words:
        on = _allowed(k)
        print("Your page on tlonix.com can ask this computer to:" if on else "Your page on tlonix.com can ask nothing of this computer. (tlonix account steer on)")
        for w in on:
            print(f"  {MAY[w][1]}")
        return 0
    if words == ["on"]:
        print("Then your page on tlonix.com can ask this computer to:\n")
        for _, about, _ in MAY.values():
            print(f"  {about}")
        print("\nand nothing else: no command, no file, no picture of your screen. While you")
        print("are logged in, tlonix.com also sees that this computer is on. Whoever can sign")
        print("in as you can ask the same. Everything asked for is shown on the screen here.\n")
        if not account.confirm("Allow it?"):
            return 1
        account.steering(k, list(MAY))
        if not _service("restart"):
            print("Allowed. It starts listening when you log in next.")
        else:
            print("Allowed. Your page: tlonix.com/me. To end it: tlonix account steer off")
        return 0
    if words == ["off"]:
        account.steering(k, [])
        _service("stop")
        try:
            account.with_key("POST", "/api/computers/listen", {"allows": [], "answers": []})
        except account.Trouble:
            pass  # (this computer decides, and it asks no more)
        print("Over. Your page can ask nothing of this computer.")
        return 0
    print("tlonix account steer [on | off]", file=sys.stderr)
    return 2
