"""python3 test_page_files.py UI: every file the app's pages name is in UI, in each language."""
import json
import os
import re
import sys

ui = sys.argv[1]
missing = []
pages = ["index.html"] + [f"{d}/index.html" for d in sorted(os.listdir(ui)) if os.path.isfile(f"{ui}/{d}/index.html")]
for page in pages:
    html = open(f"{ui}/{page}", encoding="utf-8").read()
    # every page's addresses start at the root (<base href="/"> in a language's folder)
    for f in re.findall(r'<(?:script|link|img)\b[^>]*?\b(?:src|href)="/?([^"#?:]+)"', html):
        if f == "manifest.webmanifest":
            continue  # for a browser that installs it; the web's server writes that one
        if not os.path.exists(f"{ui}/{f}"):
            missing.append(f"{page}: {f}")
for d, _, files in os.walk(f"{ui}/js"):
    for f in files:
        for name in re.findall(r'["`/](data/[\w.-]+\.\w+|js/(?:vendor/)?[\w.-]+\.js)["`]', open(f"{d}/{f}", encoding="utf-8").read()):
            if not os.path.isfile(f"{ui}/{name}"):
                missing.append(f"{f}: {name}")
with open(f"{ui}/data/music.json", encoding="utf-8") as f:
    tracks = json.load(f)["tracks"]
if len(tracks) < 100:
    missing.append(f"data/music.json: only {len(tracks)} recordings")
print("\n".join(missing) or f"{len(pages)} pages, {len(tracks)} recordings, every file is here")
sys.exit(bool(missing))
