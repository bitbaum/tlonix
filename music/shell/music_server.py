"""Klangy's own small server, on this computer only.

It gives the window its pages from the disk, and the recordings from a folder
on the disk; a recording that is not there yet is fetched from the website
once, passed on while it arrives, and kept. So the app opens without a
network, and what has been played plays again without one. It also passes on
what is played on a plugged-in keyboard or controller (music_keys.py).

Only recordings the catalogue names are fetched, only from SITE, and only
whole files are kept.
"""
import json
import os
import re
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import music_keys

SITE = "https://tlonix.com"
CHUNK = 64 * 1024
TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".txt": "text/plain; charset=utf-8", ".bin": "application/octet-stream",
}


class Arriving:
    """One recording on its way: written to `part` by one thread, read by any number while it grows."""

    def __init__(self, url, path):
        self.url, self.path, self.part = url, path, f"{path}.{os.getpid()}.part"  # two programs share the folder
        self.size = None  # known once the site has answered
        self.have = 0
        self.failed = False
        self.done = False
        self.news = threading.Condition()
        threading.Thread(target=self.fetch, daemon=True).start()

    def tell(self, **now):
        with self.news:
            for k, v in now.items():
                setattr(self, k, v)
            self.news.notify_all()

    def fetch(self):
        try:
            request = urllib.request.Request(self.url, headers={"User-Agent": "tlonix-music"})
            with urllib.request.urlopen(request, timeout=20) as r, open(self.part, "wb") as f:
                size = int(r.headers["Content-Length"])
                if r.headers.get_content_type() != "audio/mpeg":
                    raise ValueError("not a recording")
                self.tell(size=size)
                while piece := r.read(CHUNK):
                    f.write(piece)
                    f.flush()
                    self.tell(have=self.have + len(piece))
            if self.have != size:
                raise ValueError(f"{self.have} of {size} bytes")
            os.replace(self.part, self.path)
            self.tell(done=True)
        except Exception as e:  # no network, a full disk, a cut connection: this one is given up, the next try starts afresh
            print(f"[music] {os.path.basename(self.path)}: {e}", flush=True)
            try:
                os.unlink(self.part)
            except OSError:
                pass
            self.tell(failed=True)

    def wait_size(self):
        with self.news:
            self.news.wait_for(lambda: self.size is not None or self.failed, 25)
            return None if self.failed else self.size

    def wait_until(self, n):
        """True once the first n bytes are here."""
        with self.news:
            self.news.wait_for(lambda: self.have >= n or self.failed, 60)
            return self.have >= n


def loading(part):
    """Whether the program that wrote this half of a recording (its number is in the name) still runs."""
    pid = part.split(".")[-2]
    return pid.isdigit() and int(pid) != os.getpid() and os.path.exists(f"/proc/{pid}")


class Music:
    def __init__(self, ui, store, site=SITE):
        self.ui, self.store, self.site = os.path.realpath(ui), store, site
        os.makedirs(store, exist_ok=True)
        for f in os.listdir(store):
            if f.endswith(".part") and not loading(f):  # left by a program that was ended in the middle
                try:
                    os.unlink(os.path.join(store, f))
                except FileNotFoundError:
                    pass  # the other program was quicker
        with open(os.path.join(ui, "data", "music.json"), encoding="utf-8") as f:
            self.ids = {t["id"] for t in json.load(f)["tracks"]}
        self.arriving = {}
        self.lock = threading.Lock()

    def recording(self, name):
        """A path when the recording is on the disk, an Arriving when it is on its way, None when there is none."""
        if name not in self.ids:
            return None
        path = os.path.join(self.store, name + ".mp3")
        with self.lock:
            if os.path.exists(path):
                self.arriving.pop(name, None)
                return path
            on_its_way = self.arriving.get(name)
            if on_its_way is None or on_its_way.failed:
                on_its_way = self.arriving[name] = Arriving(f"{self.site}/audio/{name}.mp3", path)
            return on_its_way

    def page(self, path):
        """A file of the app, or the page of a folder ("/", "/de"), never anything outside."""
        f = os.path.realpath(os.path.join(self.ui, path.lstrip("/")))
        if os.path.isdir(f):
            f = os.path.join(f, "index.html")
        return f if f.startswith(self.ui + os.sep) and os.path.isfile(f) else None


def wanted(header, size):
    """`Range: bytes=a-b` as (first, last), the whole file without one, None when it cannot be met."""
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", header or "")
    if not m or not (m[1] or m[2]):
        return 0, size - 1
    if not m[1]:
        return max(0, size - int(m[2])), size - 1
    a, b = int(m[1]), min(int(m[2]) if m[2] else size - 1, size - 1)
    return (a, b) if a <= b else None


def handler(music):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def refuse(self, code):
            self.send_response(code)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            path = urllib.request.unquote(self.path.split("?")[0])
            m = re.fullmatch(r"/audio/([a-z0-9-]+)\.mp3", path)
            if m:
                return self.play(m[1])
            if path == "/midi":
                return self.keys()
            f = music.page(path)
            if not f:
                return self.refuse(404)
            with open(f, "rb") as r:
                body = r.read()
            self.send_response(200)
            self.send_header("Content-Type", TYPES.get(os.path.splitext(f)[1], "application/octet-stream"))
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(body)

        def play(self, name):
            r = music.recording(name)
            if r is None:
                return self.refuse(404)
            size = os.path.getsize(r) if isinstance(r, str) else r.wait_size()
            if size is None:
                return self.refuse(503)
            part = wanted(self.headers.get("Range"), size)
            if part is None:
                return self.refuse(416)
            a, b = part
            # opened now: a finished recording is renamed, and an open file does not mind
            try:
                f = open(r if isinstance(r, str) else (r.path if r.done else r.part), "rb")
            except FileNotFoundError:
                f = open(r.path, "rb")
            with f:
                self.send_response(206 if self.headers.get("Range") else 200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Length", str(b - a + 1))
                if self.headers.get("Range"):
                    self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
                self.end_headers()
                f.seek(a)
                while a <= b:
                    n = min(CHUNK, b - a + 1)
                    if not isinstance(r, str) and not r.wait_until(a + n):
                        self.close_connection = True  # cut short: the page sees an error, not silence
                        return
                    self.wfile.write(f.read(n))
                    a += n

        def keys(self):
            """What is plugged in ("ports": [names]), then each message as it is played: [name, status, a, b]."""
            try:
                keys = music_keys.Keys()
            except OSError:  # no sequencer on this computer
                return self.refuse(404)
            try:
                self.close_connection = True
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                heard, changed = [], True
                while True:
                    say = [f"event: ports\ndata: {json.dumps(sorted(keys.names.values()))}\n\n"] if changed else []
                    say += [f"data: {json.dumps([name, *message])}\n\n" for name, message in heard]
                    self.wfile.write("".join(say or [":\n\n"]).encode())  # nothing for a while: is the window still there?
                    heard, changed = keys.read(20)
            finally:
                keys.close()

        def handle(self):
            try:
                super().handle()
            except (BrokenPipeError, ConnectionResetError):
                pass  # the window asked for something else

    return Handler


def serve(ui, store, port, site=SITE):
    """Starts the server in the background; returns its real port."""
    return listen(Music(ui, store, site), port)


def listen(music, port):
    make = handler(music)
    try:
        s = ThreadingHTTPServer(("127.0.0.1", port), make)
    except OSError:  # somebody has the port: any other will do (kept sets are remembered per port)
        s = ThreadingHTTPServer(("127.0.0.1", 0), make)
    s.daemon_threads = True
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]
