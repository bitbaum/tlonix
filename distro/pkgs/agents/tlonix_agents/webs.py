"""Any website as an app: an entry in the menu, and a window of its own.

    tlonix web add ADDRESS [NAME]   asks the site once for its name and its picture
    tlonix web list                 the ones added here
    tlonix web remove NAME          the entry and the picture go
    tlonix web open NAME            what the menu entry runs

An entry is one file of the person's own. The site is asked when it is added,
and after that only when the person opens it.
"""

import html.parser
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

PREFIX = "tlonix-site-"
CONF = os.environ.get("TLONIX_CONF", "/etc/tlonix/cli.conf")
# Browsers that open a page as an app's window (--app), as Virgil's web apps do,
# and what each calls itself in that window's name (guide/server/webapps.mjs).
BROWSERS = {"chromium": "chrome", "brave": "brave", "google-chrome-stable": "chrome", "google-chrome": "chrome", "vivaldi": "vivaldi", "microsoft-edge": "msedge"}
MOST = 2_000_000


def _data(*more):
    return os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), *more)


def _entry(name):
    return _data("applications", f"{PREFIX}{name}.desktop")


def _slug(text):
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")[:40].strip("-")


def address(text):
    """The address as a browser would take it, or None when it is not a website's."""
    text = text if re.match(r"[a-z][a-z0-9+.-]*://", text, re.I) else f"https://{text}"
    if re.search(r"[\s\x00-\x1f\x7f\"'<>\\`]", text):
        return None
    try:
        parts = urllib.parse.urlsplit(text)
        host, _ = parts.hostname, parts.port
    except ValueError:
        return None
    if parts.scheme.lower() not in ("http", "https") or not host or parts.username is not None:
        return None
    if "." not in host and host != "localhost" and ":" not in host:
        return None
    return urllib.parse.urlunsplit(parts._replace(scheme=parts.scheme.lower(), path=parts.path or "/"))


class _Head(html.parser.HTMLParser):
    """The site's own name and its pictures, from the page's head."""

    def __init__(self):
        super().__init__()
        self.title, self.site, self.icons, self.inside = "", "", [], False

    def handle_starttag(self, tag, attrs):
        a = {k: v or "" for k, v in attrs}
        if tag == "title" and not self.title:
            self.inside = True
        elif tag == "meta" and (a.get("property") or a.get("name")) in ("og:site_name", "application-name"):
            self.site = self.site or a.get("content", "")
        elif tag == "link" and a.get("href"):
            rel = a.get("rel", "").lower().split()
            size = max([int(n) for n in re.findall(r"(\d+)x\d+", a.get("sizes", ""))] or [0])
            if "apple-touch-icon" in rel:
                self.icons.append((size or 180, a["href"]))
            elif "icon" in rel:
                self.icons.append((1000 if a["href"].split("?")[0].endswith(".svg") else size, a["href"]))

    def handle_endtag(self, tag):
        self.inside = self.inside and tag != "title"

    def handle_data(self, data):
        if self.inside:
            self.title += data


def _get(url):
    ask = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux) Tlonix", "Accept": "*/*"})
    with urllib.request.urlopen(ask, timeout=10) as answer:
        return answer.geturl(), answer.read(MOST), answer.headers.get_content_charset() or "utf-8"


def look(url):
    """(its name, its picture as bytes); either can be nothing, and a site that does not answer has neither."""
    try:
        at, body, charset = _get(url)
        head = _Head()
        try:
            text = body.decode(charset, "replace")
        except LookupError:
            text = body.decode("utf-8", "replace")
        head.feed(text)
    except (OSError, ValueError, urllib.error.URLError):
        return None
    name = " ".join((head.site or re.split(r"\s+[|·–—-]\s+", head.title.strip())[0]).split())[:40]
    for _, href in sorted(head.icons, key=lambda i: -i[0])[:4]:
        where = address(urllib.parse.urljoin(at, href))
        try:
            picture = _get(where)[1] if where else b""
        except (OSError, ValueError):
            continue
        if _kind(picture):
            return name, picture
    return name, None


def _kind(picture):
    if picture[:8] == b"\x89PNG\r\n\x1a\n" and len(picture) > 24:
        wide = struct.unpack(">I", picture[16:20])[0]
        return "png", min((s for s in (32, 48, 64, 128, 256, 512) if s >= wide), default=512)
    if b"<svg" in picture[:1000] and len(picture) < MOST:
        return "svg", 0
    return None


def _pictures(name):
    places = [("scalable", "svg"), *((f"{s}x{s}", "png") for s in (32, 48, 64, 128, 256, 512))]
    return [_data("icons/hicolor", folder, "apps", f"{PREFIX}{name}.{end}") for folder, end in places]


def _write(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fresh = f"{path}.new"
    with open(fresh, "wb") as f:
        f.write(content)
    os.replace(fresh, path)


def _look_again():
    """The desktop reads which icon folders there are when it starts, and shows an
    empty page for a picture in one made later. So it is told to read them again."""
    try:
        subprocess.run(["busctl", "--user", "emit", "/KIconLoader", "org.kde.KIconLoader", "iconChanged", "i", "0"], capture_output=True, timeout=5, check=False)
    except (OSError, subprocess.TimeoutExpired):
        pass  # (no desktop to tell: it reads them when it starts)


def _named(browser, url):
    """The entry the desktop looks for when the browser shows this address. On Wayland
    a Chromium browser takes no name for a window from --class; it makes its own."""
    parts = urllib.parse.urlsplit(url)
    window = re.sub(r"[^A-Za-z0-9._-]", "_", f"{parts.hostname}_{parts.path}")
    return _data("applications", f"{BROWSERS[browser]}-{window}-Default.desktop")


def _name_window(browser, web):
    """That entry, kept out of the menu: the website's own, so its window has its picture."""
    with open(_entry(web["id"]), encoding="utf-8", errors="replace") as f:
        rows = [line for line in f if not line.startswith("StartupWMClass=")]
    _write(_named(browser, web["address"]), ("".join(rows) + "NoDisplay=true\n").encode())


def added():
    out = []
    try:
        files = sorted(os.listdir(_data("applications")))
    except OSError:
        files = []
    for file in files:
        if file.startswith(PREFIX) and file.endswith(".desktop"):
            with open(_data("applications", file), encoding="utf-8", errors="replace") as f:
                rows = dict(line.rstrip("\n").split("=", 1) for line in f if "=" in line)
            out.append({"id": file[len(PREFIX) : -8], "name": rows.get("Name", ""), "address": rows.get("X-Tlonix-Address", "")})
    return out


def _find(words):
    want = " ".join(words)
    return next((w for w in added() if want.lower() in (w["id"], w["name"].lower()) or _slug(want) == w["id"]), None)


def add(where, name):
    url = address(where)
    if not url:
        return _no(f"'{where}' is not the address of a website")
    seen = look(url)
    host = urllib.parse.urlsplit(url).hostname
    name = " ".join(re.sub(r"[\x00-\x1f\x7f]", " ", name or (seen and seen[0]) or host.removeprefix("www.")).split())[:60]
    key = _slug(name) or _slug(host)
    there = next((w for w in added() if w["id"] == key), None)
    if there and there["address"] != url:
        return _no(f"'{there['name']}' is there already, for {there['address']}. Give this one another name:\n  tlonix web add {where} NAME")
    icon = "applications-internet"
    kind = seen and seen[1] and _kind(seen[1])
    if kind:
        for old in _pictures(key):
            if os.path.exists(old):
                os.remove(old)
        end, size = kind
        _write(_data("icons/hicolor", f"{size}x{size}" if size else "scalable", "apps", f"{PREFIX}{key}.{end}"), seen[1])
        _look_again()
        icon = f"{PREFIX}{key}"
    lines = [
        "[Desktop Entry]",
        "Type=Application",
        "Name=" + name.replace("\\", "\\\\"),
        f"Comment={host}",
        f"Exec=tlonix web open {key}",
        f"Icon={icon}",
        "Categories=Network;",
        f"StartupWMClass={PREFIX}{key}",
        f"X-Tlonix-Address={url}",
        "",
    ]
    _write(_entry(key), "\n".join(lines).encode())
    if seen is None:
        print(f"{host} did not answer, so it has no picture of its own yet.")
    print(f"{name} is in your apps now, in a window of its own.")
    print(f"To take it out again: tlonix web remove {key}")
    return 0


def remove(words):
    web = _find(words)
    if not web:
        return _no(f"no website '{' '.join(words)}' was added here (see: tlonix web list)")
    os.remove(_entry(web["id"]))
    windows = [_named(browser, web["address"]) for browser in BROWSERS if address(web["address"])]
    for file in {*_pictures(web["id"]), *windows}:
        if os.path.exists(file):
            os.remove(file)
    print(f"{web['name']} is gone from your apps. What the site keeps in your browser stays there.")
    return 0


def launch(web):
    """The program that shows it, and what it is given."""
    for browser in BROWSERS:
        path = shutil.which(browser)
        if path:
            _name_window(browser, web)
            return [path, f"--app={web['address']}", f"--class={PREFIX}{web['id']}"]
    try:
        with open(CONF, encoding="utf-8") as f:
            window = next((line[11:].strip() for line in f if line.startswith("web_window=")), "")
    except OSError:
        window = ""
    if window:
        return [window, "--web", web["address"], PREFIX + web["id"], web["name"]]
    return ["xdg-open", web["address"]]


def show(words):
    web = _find(words)
    # (The file is the person's to write; what is opened is still a website's address.)
    if not web or address(web["address"]) != web["address"]:
        return _no(f"no website '{' '.join(words)}' was added here (see: tlonix web list)")
    try:
        subprocess.Popen(launch(web), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError as e:
        return _no(f"{web['name']} did not open: {e.strerror}")
    return 0


def _no(why):
    print(f"tlonix web: {why}", file=sys.stderr)
    return 1


def main(as_json, words):
    what, more = (words[0], words[1:]) if words else ("list", [])
    if what == "add" and more:
        return add(more[0], " ".join(more[1:]))
    if what == "remove" and more:
        return remove(more)
    if what == "open" and more:
        return show(more)
    if what == "list" and not more:
        rows = added()
        if as_json:
            print(json.dumps({"websites": rows}, ensure_ascii=False))
        for r in rows if not as_json else ():
            print(f"  {r['name']}  {r['address']}")
        if not rows and not as_json:
            print("No website is an app here yet. To add one: tlonix web add ADDRESS")
        return 0
    return _no("add ADDRESS [NAME], list, remove NAME or open NAME (see: tlonix web --help)")
