"""Virgil's list of apps, as the launcher reads it.

    make-shop.py guide/apps.json shop.js      fills in `var apps`
"""
import json
import sys

ORDER = ["everyday", "browsers", "privacy", "office", "creative", "media", "gaming", "editors", "dev", "terminals", "bitbaum"]

with open(sys.argv[1]) as f:
    apps = json.load(f)["apps"]
apps.sort(key=lambda a: ORDER.index(a["category"]) if a["category"] in ORDER else len(ORDER))
shop = [
    {"name": a["name"], "summary": a["summary"], "web": "web" in a, "keys": sorted({a["name"].lower(), *(x.lower() for x in a.get("aliases", []))})}
    for a in apps
]
with open(sys.argv[2]) as f:
    text = f.read()
assert text.count("var apps = [];") == 1
with open(sys.argv[2], "w") as f:
    f.write(text.replace("var apps = [];", "var apps = " + json.dumps(shop, ensure_ascii=False) + ";"))
