"""What stands between a coding helper in a box and two things it needs from outside.

Nix: the usual entrance gives a "trusted" person's programs the power to take
over the computer (they may switch a build's walls off). Through this door
nobody is trusted, and ordinary work goes on.

GitHub: the key stays out here. What the helper sends to GitHub passes through
and gets it on the way. The helper can do what the sign-in allows, for as long
as it runs; it cannot read the key or take it along.
"""

import base64
import contextlib
import hmac
import http.client
import http.server
import os
import secrets
import shutil
import signal
import socket
import socketserver
import subprocess
import tempfile
import threading

HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", "host", "authorization"}
API = {"api.github.com", "uploads.github.com"}


def github_key():
    """The person's own sign-in to GitHub, or nothing. Never printed, never an argument of a program."""
    if not shutil.which("gh"):
        return ""
    try:
        r = subprocess.run(["gh", "auth", "token", "--hostname", "github.com"], capture_output=True, text=True, timeout=10, stdin=subprocess.DEVNULL, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


class _Unix(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass  # (somebody hung up)


class _Tcp(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass


class _Pass(http.server.BaseHTTPRequestHandler):
    """Hands a request on and the answer back, as they come."""

    protocol_version = "HTTP/1.1"
    connect = http.client.HTTPSConnection  # (a stand-in in the test)

    def log_message(self, *a):
        pass

    def address_string(self):
        return "box"

    def where(self):
        """(host, path, what it is signed with) or None."""
        raise NotImplementedError

    def body(self):
        if "chunked" in self.headers.get("transfer-encoding", "").lower():
            while size := int(self.rfile.readline().split(b";")[0], 16):
                left = size
                while left:
                    piece = self.rfile.read(min(left, 65536))
                    if not piece:
                        raise ConnectionError
                    left -= len(piece)
                    yield piece
                self.rfile.readline()
            while self.rfile.readline().strip():
                pass
            return
        left = int(self.headers.get("content-length") or 0)
        while left:
            piece = self.rfile.read(min(left, 65536))
            if not piece:
                raise ConnectionError
            left -= len(piece)
            yield piece

    def go(self):
        to = self.where()
        if not to:
            self.close_connection = True
            return self.send_error(403)
        host, path, signed = to
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP}
        headers["Host"] = host
        if signed:
            headers["Authorization"] = signed
        long = "content-length" in self.headers
        sends = long or "transfer-encoding" in self.headers
        c = self.connect(host, timeout=300)
        try:
            c.request(self.command, path, body=self.body() if sends else None, headers=headers, encode_chunked=sends and not long)
            r = c.getresponse()
            self.send_response_only(r.status, r.reason)
            for k, v in r.getheaders():
                if k.lower() not in HOP:
                    self.send_header(k, v)
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            while piece := r.read1(65536):
                self.wfile.write(piece)
                self.wfile.flush()
        finally:
            c.close()

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_HEAD = go


def _nix(listener):
    program = shutil.which("nix")
    say = ["--extra-experimental-features", "daemon-trust-override mounted-ssh-store", "daemon", "--stdio", "--process-ops", "--force-untrusted"]
    env = {k: v for k, v in os.environ.items() if k not in ("NIX_REMOTE", "NIX_CONFIG")}

    def one(conn):
        with conn:
            subprocess.run([program, *say], stdin=conn, stdout=conn, stderr=subprocess.DEVNULL, env=env, check=False)

    while True:
        try:
            conn, _ = listener.accept()
        except OSError:
            return
        threading.Thread(target=one, args=(conn,), daemon=True).start()


class Doors:
    """Open while the helper runs. `at` is the folder with them, `env` what the helper is told."""

    INSIDE = "/run/tlonix-doors"

    def __init__(self, key=None, connect=None):
        self.at = tempfile.mkdtemp(prefix="tlonix-doors-", dir=os.environ.get("XDG_RUNTIME_DIR") or None)  # (0700)
        self.env, self.open = {}, []
        if shutil.which("nix"):
            s = socket.socket(socket.AF_UNIX)
            s.bind(f"{self.at}/nix")
            s.listen()
            threading.Thread(target=_nix, args=(s,), daemon=True).start()
            self.open.append(s.close)
            self.env["NIX_REMOTE"] = f"unix://{self.INSIDE}/nix"
        key = github_key() if key is None else key
        self.github = bool(key)
        if key:
            self._github(key, connect or http.client.HTTPSConnection)

    def _github(self, key, connect):
        secret = secrets.token_urlsafe(24)
        basic = "Basic " + base64.b64encode(f"x-access-token:{key}".encode()).decode()

        class Api(_Pass):
            def where(self):
                host = self.headers.get("host", "").lower()
                # (Files it is sent on to, elsewhere, go without the key.)
                return host, self.path, f"token {key}" if host in API else ""

        class Git(_Pass):
            def where(self):
                _, given, path = [*self.path.split("/", 2), "", ""][:3]
                return ("github.com", "/" + path, basic) if hmac.compare_digest(given.encode(), secret.encode()) else None

        Api.connect = Git.connect = staticmethod(connect)
        api, git = _Unix(f"{self.at}/github", Api), _Tcp(("127.0.0.1", 0), Git)
        for s in (api, git):
            threading.Thread(target=s.serve_forever, daemon=True).start()
            self.open += [s.shutdown, s.server_close]
        os.mkdir(f"{self.at}/gh")
        with open(f"{self.at}/gh/config.yml", "w") as f:
            f.write(f'version: "1"\nhttp_unix_socket: {self.INSIDE}/github\n')
        here = f"url.http://127.0.0.1:{git.server_address[1]}/{secret}/.insteadOf"
        ways = ["https://github.com/", "git@github.com:", "ssh://git@github.com/"]
        self.env |= {"GH_CONFIG_DIR": f"{self.INSIDE}/gh", "GH_TOKEN": "kept-outside-the-box", "GIT_CONFIG_COUNT": str(len(ways))}
        for i, way in enumerate(ways):
            self.env |= {f"GIT_CONFIG_KEY_{i}": here, f"GIT_CONFIG_VALUE_{i}": way}

    def around(self, line):
        """Runs it and stays outside, to keep the doors open; ends as it ends."""
        try:
            p = subprocess.Popen(line)
            for s in (signal.SIGTERM, signal.SIGHUP):
                signal.signal(s, lambda n, _: p.send_signal(n))
            signal.signal(signal.SIGINT, signal.SIG_IGN)  # (the terminal gives it to the helper too)
            code = p.wait()
        finally:
            self.close()
        return 128 - code if code < 0 else code

    def close(self):
        for f in self.open:
            with contextlib.suppress(OSError):
                f()
        shutil.rmtree(self.at, ignore_errors=True)
