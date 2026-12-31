"""`tlonix web`: a website that is an app, against a small site of our own.

    CLI=<the tlonix package> python3 distro/tests/webs.py
"""

import http.server
import json
import os
import struct
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

W = Path(tempfile.mkdtemp(prefix="webs."))
TLONIX = os.environ["CLI"] + "/bin/tlonix" if "CLI" in os.environ else None
PNG = b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", 180, 180) + b"\x08\x06\0\0\0" + b"\0" * 40
asked = []
failed = 0


def check(what, good, more=""):
    global failed
    print(("ok    " if good else "FAIL  ") + what, flush=True)
    if not good:
        failed += 1
        print("      | " + str(more).replace("\n", "\n      | "), flush=True)


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        asked.append(self.path)
        pages = {
            "/": (b'<title>Inbox (3) | Post</title><meta property="og:site_name" content="Post &amp; Co"><link rel="icon" sizes="16x16" href="/no.ico"><link rel="apple-touch-icon" href="touch.png">', "text/html"),
            "/plain": (b"<title>Only a title - The Site</title>", "text/html"),
            "/evil": (b"<title>x\nExec=rm -rf ~\n</title><link rel=icon href='file:///etc/passwd'>", "text/html"),
            "/touch.png": (PNG, "image/png"),
        }
        body, kind = pages.get(self.path, (b"", ""))
        self.send_response(200 if body else 404)
        self.send_header("Content-Type", kind or "text/plain")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
threading.Thread(target=server.serve_forever, daemon=True).start()
AT = f"http://localhost:{server.server_port}"
(W / "bin").mkdir()
env = {**os.environ, "HOME": str(W), "XDG_DATA_HOME": str(W / "share"), "TLONIX_CONF": str(W / "conf"), "PATH": f"{W}/desk{os.pathsep}{os.environ['PATH']}"}
# (A desktop of the test's own: the real one is not told anything.)
(W / "desk").mkdir()
(W / "desk/busctl").write_text(f'#!/bin/sh\necho "$@" >> {W}/told\n')
(W / "desk/busctl").chmod(0o755)
if not TLONIX:  # beside the sources, without a build
    here = Path(__file__).resolve().parent.parent / "pkgs/agents"
    env["PYTHONPATH"] = str(here)


def web(*args, **more):
    start = [TLONIX, "web"] if TLONIX else [sys.executable, "-B", "-m", "tlonix_agents", "web"]
    r = subprocess.run([*start, *args], env={**env, **more}, capture_output=True, text=True, timeout=60)
    return r.returncode, r.stdout + r.stderr


apps = W / "share/applications"

code, out = web("add", AT)
entry = apps / "tlonix-site-post-co.desktop"
text = entry.read_text() if entry.exists() else ""
check("a website is in the menu under its own name", code == 0 and "Name=Post & Co\n" in text and "Post & Co is in your apps" in out, out + text)
check("the entry holds a command and an address, not a path of the system", "Exec=tlonix web open post-co\n" in text and f"X-Tlonix-Address={AT}/\n" in text and "/nix/store" not in text, text)
picture = W / "share/icons/hicolor/256x256/apps/tlonix-site-post-co.png"
check("with the picture it has for this", picture.exists() and picture.read_bytes() == PNG and "Icon=tlonix-site-post-co\n" in text, text)
check("the site was asked for the page and the picture, and no more", asked[0] == "/" and set(asked) <= {"/", "/touch.png", "/no.ico"}, asked)
told = (W / "told").read_text().splitlines() if (W / "told").exists() else []
check("the desktop is told once to look for the new picture", told == ["--user emit /KIconLoader org.kde.KIconLoader iconChanged i 0"], told)

code, out = web("add", AT + "/plain")
check("without a name of its own, the title's first part", (apps / "tlonix-site-only-a-title.desktop").exists(), out)
code, out = web("add", AT + "/plain", "Post", "&", "Co")
check("a name that is taken is not written over", code == 1 and "another name" in out and entry.read_text() == text, out)
code, out = web("add", AT + "/plain", "Mine")
check("a name of the person's own", code == 0 and "Name=Mine\n" in (apps / "tlonix-site-mine.desktop").read_text(), out)
web("add", AT + "/evil")
lines = [line for f in apps.iterdir() for line in f.read_text().splitlines() if line.startswith("Exec=")]
check("a title cannot write a line into the entry", len(lines) == len(list(apps.iterdir())) and all(line.startswith("Exec=tlonix web open ") for line in lines), lines)
check("and no picture is taken from this computer", len(list((W / "share/icons").rglob("*.*"))) == 1, list((W / "share/icons").rglob("*.*")))

code, out = web("add", "http://localhost:1/", "Away")
check("a site that does not answer is added all the same, and it says so", code == 0 and "did not answer" in out and "Icon=applications-internet" in (apps / "tlonix-site-away.desktop").read_text(), out)
for bad in ("file:///etc/passwd", "javascript:alert(1)", "not an address", "https://a b.com", "https://me:secret@example.com", "word", "https://"):
    code, out = web("add", bad)
    check(f"not a website's address: {bad}", code == 1 and "is not the address" in out, out)

said = W / "said"
(W / "window").write_text(f'#!/bin/sh\nprintf "%s\\n" "$@" > {said}\n')
(W / "window").chmod(0o755)
(W / "conf").write_text(f"flake=/x\nweb_window={W}/window\n")


def opened(name, **more):
    said.unlink(missing_ok=True)
    code, out = web("open", name, **more)
    for _ in range(50):
        if said.exists() and said.read_text():
            break
        time.sleep(0.1)
    return code, said.read_text().splitlines() if said.exists() else out


base = os.pathsep.join(p for p in os.environ["PATH"].split(os.pathsep) if not any(Path(p, b).exists() for b in ("chromium", "brave", "google-chrome", "google-chrome-stable", "vivaldi", "microsoft-edge")))
code, got = opened("post-co", PATH=base)
check("it opens in a window of its own", got == ["--web", AT + "/", "tlonix-site-post-co", "Post & Co"], got)
(W / "bin/chromium").write_text((W / "window").read_text())
(W / "bin/chromium").chmod(0o755)
code, got = opened("Post & Co", PATH=f"{W}/bin{os.pathsep}{base}")
check("or in the browser's, if there is one that can", got == [f"--app={AT}/", "--class=tlonix-site-post-co"], got)
# Chromium's own name for that window, which the desktop looks its picture up by.
window = apps / "chrome-localhost__-Default.desktop"
text = window.read_text() if window.exists() else ""
check("whose window has the website's picture, and no place in the menu", "Icon=tlonix-site-post-co\n" in text and "NoDisplay=true\n" in text and "StartupWMClass" not in text, text)
(apps / "tlonix-site-bent.desktop").write_text("[Desktop Entry]\nName=Bent\nX-Tlonix-Address=file:///etc/passwd\n")
code, got = opened("bent", PATH=base)
check("an entry bent by hand opens nothing but a website", code == 1 and "no website" in got, got)

code, out = web("list", "--json")
rows = {r["id"]: r["address"] for r in json.loads(out)["websites"]}
check("the list, for a program", rows.get("post-co") == AT + "/" and "mine" in rows, out)
code, out = web("remove", "Post & Co")
check("removed, the entry, its window's name and the picture are gone", code == 0 and not entry.exists() and not window.exists() and not picture.exists() and (apps / "tlonix-site-mine.desktop").exists(), out)
code, out = web("remove", "nothing-here")
check("nothing to remove is said", code == 1 and "no website" in out, out)

print(f"{failed} failed")
raise SystemExit(1 if failed else 0)
