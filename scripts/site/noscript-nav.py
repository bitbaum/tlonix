#!/usr/bin/env python3
"""Write every page's no-script menu from the menu in site/js/common.js: each page, but the page itself.

    python3 -I scripts/site/noscript-nav.py            # rewrite in place

Run it after adding a page to MENU, before scripts/site/i18n.py.
"""
import re
from pathlib import Path

SITE = Path(__file__).resolve().parents[2] / "site"
NAV = re.compile(r'(<nav class="wrap noscript-nav"[^>]*>)(.*?)(</nav>)')


def pages():
    js = (SITE / "js" / "common.js").read_text()
    js = js[js.index("const MENU"):]
    out = [("index.html", "Overview")]
    for href, label in re.findall(r'href: "([a-z-]+\.html)"[^}]*?label: (?:t\()?"([^"]+)"', js):
        if href not in dict(out):
            out.append((href, label))
    return out


def nav_for(name, html):
    links = " · ".join(f'<a href="{h}">{l}</a>' for h, l in pages() if h != name)
    return NAV.sub(lambda m: m.group(1) + links + m.group(3), html, count=1)


if __name__ == "__main__":
    for f in sorted(SITE.glob("*.html")):
        s = f.read_text()
        t = nav_for(f.name, s)
        if t != s:
            f.write_text(t)
            print("wrote", f.name)
