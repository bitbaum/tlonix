"""Plasma's programs under names that say what they are.

    plain-names.py OUT hide=ID,ID FOLDER...

"Dolphin" becomes "Files", with "Dolphin" kept as the second name, so that
whoever types either finds it. In every other language the program's own
translated kind ("Dateiverwaltung", "Gestionnaire de fichiers") becomes the
name. Only the menu entry changes: a copy under the same id, which the module
puts before the original; the program is KDE's own, and says so in its About.
"""
import os
import re
import sys

NAMES = {
    "org.kde.dolphin": "Files",
    "org.kde.gwenview": "Pictures",
    "org.kde.okular": "Documents",
    "org.kde.kate": "Text Editor",
    "org.kde.elisa": "Music",
    "org.kde.ark": "Archives",
    "org.kde.spectacle": "Screenshot",
    "org.kde.kcalc": "Calculator",
    "org.kde.haruna": "Videos",
}


def entry(text, name):
    """The text of a menu entry, with its name and its kind exchanged."""
    head, *rest = re.split(r"(?m)^(?=\[(?!Desktop Entry\]))", text)
    own = re.search(r"(?m)^Name=(.*)$", head).group(1)
    kinds = dict(re.findall(r"(?m)^GenericName\[([^\]]+)\]=(.*)$", head))
    keys = re.search(r"(?m)^Keywords=(.*)$", head)
    lines = [l for l in head.splitlines() if not re.match(r"(GenericName|Name|Keywords)(\[[^\]]*\])?=", l)]
    keep = re.findall(r"(?m)^Keywords\[[^\]]+\]=.*$", head)
    at = lines.index("[Desktop Entry]") + 1
    lines[at:at] = [
        f"Name={name}",
        *(f"Name[{lang}]={kind}" for lang, kind in kinds.items() if not lang.startswith("en")),
        f"GenericName={own}",
        "Keywords=" + own + ";" + (keys.group(1) if keys else ""),
        *keep,
    ]
    return "\n".join(lines).rstrip("\n") + "\n" + ("\n" + "".join(rest) if rest else "")


def hidden(text):
    return re.sub(r"(?m)^NoDisplay=.*\n", "", text).replace("[Desktop Entry]\n", "[Desktop Entry]\nNoDisplay=true\n", 1)


def main(out, hide, folders):
    hide = [h for h in hide.removeprefix("hide=").split(",") if h]
    os.makedirs(out, exist_ok=True)
    for folder in folders:
        for id in {*NAMES, *hide}:
            file = os.path.join(folder, "share/applications", id + ".desktop")
            if not os.path.exists(file):
                continue
            with open(file) as f:
                text = f.read()
            with open(os.path.join(out, id + ".desktop"), "w") as f:
                f.write(hidden(text) if id in hide else entry(text, NAMES[id]))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
