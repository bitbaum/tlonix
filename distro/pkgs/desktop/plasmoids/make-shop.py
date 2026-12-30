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
# Not an app (its words are in shared/words.json), but looked for in the same line; Virgil asks before anything is found.
shop.insert(0, {
    "name": "Printers", "summary": "Find a printer, and print", "web": False, "wish": "Set up a printer", "picture": "printer",
    "keys": ["print", "printer", "printers", "printing", "drucker", "drucken", "imprimante", "imprimer", "impresora", "impressora", "imprimir"],
})
with open(sys.argv[2]) as f:
    text = f.read()
assert text.count("var apps = [];") == 1
with open(sys.argv[2], "w") as f:
    f.write(text.replace("var apps = [];", "var apps = " + json.dumps(shop, ensure_ascii=False) + ";"))
