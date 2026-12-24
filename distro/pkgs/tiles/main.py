"""Change the tiling script: its main file and its code.

Out: the icon installer, which writes into the home folder. In: Edge.qml, the
line around the window that has the keyboard. And a window that is on top and on
every desktop (Meta+Alt+O) floats for as long as it is, and is a tile again after.
"""
import re
import sys

text = open(sys.argv[1]).read()
new, n = re.subn(r"    Loader \{\n        id: iconInstaller\n.*?\n    \}\n", "    Edge {}\n", text, flags=re.S)
if n != 1 or "iconinstaller" in new.lower():
    sys.exit("the icon installer is not where it was")
open(sys.argv[1], "w").write(new)

code = open(sys.argv[2]).read()
for old, new in (
    ("    get shouldFloat() {\n        return (this.floatConfig", "    get pinned() {\n        return !this.window.deleted && this.window.keepAbove && this.window.onAllDesktops;\n    }\n"),
    ("        if (this.window.fullScreen)\n            return WindowState.NativeFullscreen;", "        if (this.window.pinned)\n            return WindowState.Floating;\n"),
    # Tiles switched off: they put back what they found, but not over this.
    ("            if (this.layerManaged) {\n                this.window.keepAbove = this.keepAboveOriginal;", None),
):
    if code.count(old) != 1:
        sys.exit(f"the tiling script changed shape: {old!r}")
    code = code.replace(old, new + old if new else old.replace("this.layerManaged", "this.layerManaged && !this.pinned"))
open(sys.argv[2], "w").write(code)
