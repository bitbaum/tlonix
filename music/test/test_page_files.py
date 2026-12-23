"""python3 test_page_files.py UI: every file the app's page names is in UI, in each language."""
import os
import re
import sys

ui = sys.argv[1]
missing = []
pages = ["music.html"] + [f"{d}/music.html" for d in sorted(os.listdir(ui)) if os.path.isfile(f"{ui}/{d}/music.html")]
for page in pages:
    html = open(f"{ui}/{page}", encoding="utf-8").read()
    # every page's addresses start at the root (<base href="../"> in a language's folder)
    for f in re.findall(r'<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"#?:]+)"', html):
        if not os.path.isfile(f"{ui}/{f}"):
            missing.append(f"{page}: {f}")
for d, _, files in os.walk(f"{ui}/js"):
    for f in files:
        for name in re.findall(r'["`](data/[\w.-]+|js/(?:vendor/)?[\w.-]+\.js)["`]', open(f"{d}/{f}", encoding="utf-8").read()):
            if not os.path.isfile(f"{ui}/{name}"):
                missing.append(f"{f}: {name}")
print("\n".join(missing) or f"{len(pages)} pages, every file is here")
sys.exit(bool(missing))
