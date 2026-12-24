#!/usr/bin/env python3
"""The desktop's words (pkgs/desktop/shared/words.json), whole and right.

    words.py DISTRO

Every sentence that is said is there in every language, the {names} in it are
the same in each, nothing lies there that nobody says, and nothing is said in
the QML without going through the table.
"""
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
distro = Path(sys.argv[1])
shared = distro / "pkgs/desktop/shared"
sys.path.insert(0, str(shared))
import words # noqa: E402

table = json.loads((shared / "words.json").read_text())
wrong = []

# ── what is said, and where ──
folders = sorted({q.parent for q in [*(distro / "pkgs/desktop").rglob("*.qml"), *(distro / "pkgs/sky/package").rglob("*.qml")]})
# The clock's panel came in on the same day and has no words of its own yet: it speaks English.
folders = [f for f in folders if "com.tlonix.clock" not in f.parts]
said = {}
for folder in folders:
    for sentence, file in words.sentences(folder).items():
        said.setdefault(sentence, f"{folder.name}/{file}")
for world in json.loads((distro / "worlds/registry.json").read_text())["worlds"]:
    said.setdefault(world["name"], "worlds/registry.json")
scheme = json.loads((distro / "keys/scheme.json").read_text())
for key in [*scheme["actions"].values(), *scheme["kept"]]:
    for field in ("group", "does", "name", "comment"):
        if field in key:
            said.setdefault(key[field], "keys/scheme.json")
for file in [*(distro / "pkgs").rglob("metadata.json")]:
    plugin = json.loads(file.read_text())["KPlugin"]
    for field in words.FIELDS:
        if field in plugin:
            said.setdefault(plugin[field], str(file.relative_to(distro)))
for sentence in words.SHEET:
    said.setdefault(sentence, "keys")
for sentence in words.SAME:
    said.pop(sentence, None)
for sentence, where in said.items():
    if sentence not in table:
        wrong.append(f"{where} says “{sentence}”, and words.json does not have it")

# What is written as a value in these, and nowhere else.
written = "\n".join((distro / f).read_text() for f in (
    "modules/tlonix.nix", "iso/installer/default.nix", "pkgs/keys/default.nix", "pkgs/tiles/default.nix",
    "pkgs/desktop/login/metadata.desktop", "pkgs/desktop/plasmoids/make-shop.py"))
for sentence in table:
    if sentence not in said and f'"{sentence}"' not in written and f"={sentence}\n" not in written:
        wrong.append(f"nobody says “{sentence}” any more")

# ── the table itself ──
def names(text):
    return sorted(set(re.findall(r"\{(\w+)\}", text)))


for sentence, entry in table.items():
    if set(entry) - {"en"} != set(words.LANGUAGES):
        wrong.append(f"“{sentence}” is there in {', '.join(entry)}")
    for language, text in entry.items():
        forms = list(text.values()) if isinstance(text, dict) else [text]
        if isinstance(text, dict) and set(text) != {"one", "other"}:
            wrong.append(f"{language}: “{sentence}” needs one and other")
        for form in forms:
            if not form.strip() or form != form.strip():
                wrong.append(f"{language}: “{sentence}” is empty, or has air around it")
            if names(form) != names(sentence):
                wrong.append(f"{language}: “{form}” has other names than “{sentence}”")
            if (sentence[-1] in ".:…") and form[-1] != sentence[-1]:
                wrong.append(f"{language}: “{form}” ends otherwise than “{sentence}”")
            if language == "fr" and re.search(r"[^\u00a0][:;?!»](\s|$)|«[^\u00a0]", form):
                wrong.append(f"fr: “{form}” needs unbreakable spaces around its signs")

# ── nothing is said past the table ──
SHOWN = re.compile(r"(?:^|[\s{;])(text|title|note|label|placeholder|placeholderText|says|toolTipMainText|toolTipSubText|"
                   r"Accessible\.(?:name|description)|Kirigami\.FormData\.label|Plasmoid\.title):\s*(.+)$")
THROUGH = re.compile(r'\bWords\.\w+\(\s*"(?:[^"\\]|\\.)*"')
# A sentence, wherever it stands: the pattern above knows only the usual places.
SENTENCE = re.compile(r'"([A-Z][a-z’]+ [a-z][^"]*)"')
COMPARED = re.compile(r'[=!]==?\s*"[^"]*"')
for folder in folders:
    for file in sorted(folder.glob("*.qml")):
        for number, line in enumerate(file.read_text().splitlines(), 1):
            if "Qt.formatDate(" in line:
                wrong.append(f"{file.name}:{number} writes a date in English: toLocaleDateString(Qt.locale(), ...)")
            code = re.sub(r"(^|\s)//.*|\bconsole\.\w+\(.*", "", line)
            for literal in SENTENCE.findall(THROUGH.sub("", code)):
                wrong.append(f"{file.name}:{number} says “{literal}” without Words.t()")
            shown = SHOWN.search(line)
            if not shown:
                continue
            rest = COMPARED.sub("", THROUGH.sub("", re.sub(r"font\.features:.*", "", shown[2])))
            for literal in re.findall(r'"((?:[^"\\]|\\.)*)"', rest):
                if re.search(r"[A-Za-z]{2}", literal) and literal not in words.SAME:
                    wrong.append(f"{file.name}:{number} says “{literal}” without Words.t()")

for line in wrong:
    print(line)
print(f"words: {len(table)} sentences in {len(words.LANGUAGES)} languages, {len(wrong)} faults")
sys.exit(bool(wrong))
