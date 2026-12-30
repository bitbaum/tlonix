"""The door to Virgil's own service: his private socket, as `tlonix-guide ask` uses it.

The socket and the token are files only this person may read (mode 0600), so
whoever can call this is one of the person's own programs. No network port.
"""

import http.client
import json
import os
import re
import socket

NOT_RUNNING = "Virgil is not running. Start him: systemctl --user start tlonix-guide"


class NotRunning(Exception):
    """His service does not answer."""


class Refused(Exception):
    """He answered, and the answer is no. The text is his."""


def folder():
    runtime = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    return os.path.join(runtime, "tlonix-guide")


class _Local(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(os.path.join(folder(), "guide.sock"))


def _open(method, path, body, timeout):
    try:
        with open(os.path.join(folder(), "token"), encoding="utf-8") as f:
            token = f.read().strip()
        c = _Local("localhost", timeout=timeout)
        data = None if body is None else json.dumps(body).encode()
        c.request(method, path, data, {"x-guide-token": token, "content-type": "application/json"})
        return c, c.getresponse()
    except TimeoutError as e:
        raise Refused(f"Virgil did not answer in {timeout} seconds") from e
    except (OSError, http.client.HTTPException) as e:
        raise NotRunning(NOT_RUNNING) from e


def call(method, path, body=None, timeout=60):
    """One question, one answer in JSON."""
    c, r = _open(method, path, body, timeout)
    try:
        text = r.read().decode("utf-8", "replace")
    except (OSError, http.client.HTTPException) as e:
        raise NotRunning(NOT_RUNNING) from e
    finally:
        c.close()
    try:
        out = json.loads(text or "{}")
    except ValueError as e:
        raise Refused(f"Virgil's answer could not be read ({r.status})") from e
    if r.status >= 300:
        raise Refused(out.get("error") or f"Virgil said no ({r.status})")
    return out


def stream(path, body, timeout=600):
    """An answer that comes in pieces: (event, data), as they arrive."""
    c, r = _open("POST", path, body, timeout)
    try:
        if "event-stream" not in (r.getheader("content-type") or ""):
            out = json.loads(r.read().decode("utf-8", "replace") or "{}")
            yield "refused", {"message": out.get("error") or f"Virgil said no ({r.status})"}
            return
        event = None
        for raw in r:
            line = raw.decode("utf-8", "replace").rstrip("\r\n")
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: ") and event:
                yield event, json.loads(line[6:])
                event = None
    except (OSError, ValueError, http.client.HTTPException) as e:
        raise NotRunning("Virgil stopped in the middle of his answer.") from e
    finally:
        c.close()


_CONTROL = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|[\x00-\x08\x0b-\x1f\x7f-\x9f]")


def plain(text):
    """Words for a terminal: nothing in them may move the cursor or paint."""
    return _CONTROL.sub("", str(text))
