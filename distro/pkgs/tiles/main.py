"""Change the tiling script's main file.

Out: the icon installer, which writes into the home folder. In: Edge.qml, the
line around the window that has the keyboard.
"""
import re
import sys

text = open(sys.argv[1]).read()
new, n = re.subn(r"    Loader \{\n        id: iconInstaller\n.*?\n    \}\n", "    Edge {}\n", text, flags=re.S)
if n != 1 or "iconinstaller" in new.lower():
    sys.exit("the icon installer is not where it was")
open(sys.argv[1], "w").write(new)
