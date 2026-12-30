"""Give the tiling script the keys of distro/keys/scheme.json, and no others.

  keys.py SCHEME SHORTCUTS_QML
"""
import json
import re
import sys

scheme = json.load(open(sys.argv[1]))
wanted = {t["is"][1]: t["key"] for t in scheme["kept"] if t.get("only") == "tlonix" and "is" in t}
text = open(sys.argv[2]).read()
seen = set()


def one(m):
    name = m.group(2)
    seen.add(name)
    return f'{m.group(1)}{wanted.get(name, "")}"'


text = re.sub(r'(name: "(Krohnkite\w+)";\s*text: "[^"]*";\s*sequence: ")[^"]*"', one, text)
left = re.findall(r'sequence: "([^"]+)"', text)
if set(wanted) - seen or sorted(left) != sorted(wanted.values()):
    sys.exit(f"the script's keys changed shape: not found {set(wanted) - seen}, left {left}")
open(sys.argv[2], "w").write(text)
