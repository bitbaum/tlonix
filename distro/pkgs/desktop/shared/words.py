#!/usr/bin/env python3
"""Tlonix's words in the other languages, put where they are read.

    words.py qml FOLDER [registry.json]     FOLDER/words.js: what the .qml and .js files
                                            in FOLDER say, and the names of the Worlds
    words.py entries FILE...                Name[de]=... beside Name= in a .desktop file,
                                            "Name[de]" beside "Name" in a metadata.json
    words.py keys keys.json OUT             what the sheet of keys says (distro/pkgs/keys)

The one table is words.json: the English sentence, and under it de, es, fr and
pt-BR (and "en" where English too has one form for one and another for
several). A sentence that is not in it stops the build.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
LANGUAGES = ["de", "es", "fr", "pt-BR"]
FIELDS = ["Name", "GenericName", "Comment", "Description"]
# Names that are the same in every language.
SAME = {"Virgil", "Klangy", "Terminal", "KRunner", "Tlonix", "Tlonix Sky", "Tlonix Glass"}
SAID = re.compile(r'\bWords\.(?:t|mark|theirs)\(\s*("(?:[^"\\]|\\.)*")')


def sentences(folder):
    """Every sentence the QML and JavaScript of a folder says, in the order it stands there."""
    said = {}
    for file in sorted([*Path(folder).glob("*.qml"), *Path(folder).glob("*.js")]):
        if file.name == "words.js": # (it explains itself with a few)
            continue
        for found in SAID.findall(file.read_text()):
            said[json.loads(found)] = file.name
    return said


def entry(table, english, where):
    have = table.get(english)
    if not have or any(not have.get(l) for l in LANGUAGES):
        sys.exit(f"words.json: {where} says “{english}”, which is not there in {', '.join(LANGUAGES)}")
    return have


def qml(table, words_js, folder, registry=None):
    said = sentences(folder)
    if registry:
        for w in json.loads(Path(registry).read_text())["worlds"]:
            said |= {s: "the Worlds" for s in (w["name"], w["tagline"], "\n".join(w["haiku"]))}
    mine = {s: entry(table, s, where) for s, where in said.items()}
    text = words_js.replace("var TABLE = {};", "var TABLE = " + json.dumps(mine, ensure_ascii=False) + ";", 1)
    assert text != words_js or not mine
    (Path(folder) / "words.js").write_text(text)


def fields(table, field, english, where):
    """[("Name[de]", "..."), ...]"""
    if english in SAME:
        return []
    have = entry(table, english, where)
    out = [(f"{field}[{l.replace('-', '_')}]", have[l]) for l in LANGUAGES]
    if "ß" in have["de"]:
        out += [(f"{field}[de_{land}]", have["de"].replace("ß", "ss")) for land in ("CH", "LI")]
    return out


def entries(table, file):
    path = Path(file)
    if path.suffix == ".json":
        data = json.loads(path.read_text())
        plugin = {}
        for key, value in data["KPlugin"].items():
            plugin[key] = value
            if key in FIELDS:
                plugin |= dict(fields(table, key, value, file))
        path.write_text(json.dumps(data | {"KPlugin": plugin}, ensure_ascii=False, indent=4) + "\n")
        return
    out = []
    for line in path.read_text().splitlines():
        out.append(line)
        key, _, value = line.partition("=")
        if key in FIELDS:
            out += [f"{k}={v}" for k, v in fields(table, key, value, file)]
    path.write_text("\n".join(out) + "\n")


# What tlonix-keys says of its own, beside what the list says.
SHEET = ["Keys", "Does", "As they are on this computer now. Change one in System Settings, Shortcuts, or in the flake with tlonix.keys."]


def keys(table, listed, out):
    data = json.loads(Path(listed).read_text())
    said = [*SHEET, *(x for k in [*data["actions"].values(), *data["kept"]] for x in (k["group"], k["does"]))]
    mine = {s: entry(table, s, "the list of keys") for s in said if s not in SAME}
    Path(out).write_text(json.dumps(mine, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    what, *rest = sys.argv[1:]
    table = json.loads((HERE / "words.json").read_text())
    if what == "qml":
        qml(table, (HERE / "words.js").read_text(), *rest)
    elif what == "keys":
        keys(table, *rest)
    elif what == "entries":
        for file in rest:
            entries(table, file)
    else:
        sys.exit(__doc__)
