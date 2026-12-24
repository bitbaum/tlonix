#!/usr/bin/env python3
"""Tlonix keys: run an action, or show every key as it is on this computer.

  tlonix-keys                 the cheat sheet (Meta+K)
  tlonix-keys show
  tlonix-keys run ACTION      virgil, virgilSpeak, terminal, browser, files,
                              music, settings, tiles, world, sheet
  tlonix-keys list            the table, as text
"""
from __future__ import annotations

import configparser
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

KEYS_JSON = Path(os.environ.get("TLONIX_KEYS_JSON", "/run/current-system/sw/share/tlonix/keys.json"))
if not KEYS_JSON.is_file():
    here = Path(__file__).resolve().parent.parent / "share/tlonix/keys.json"
    if here.is_file():
        KEYS_JSON = here


def load() -> dict:
    return json.loads(KEYS_JSON.read_text())


def language() -> str:
    """The first language of the person's that we have words in; "" is English."""
    said = [os.environ.get(v, "") for v in ("LC_ALL", "LC_MESSAGES", "LANG")]
    locale = next((v for v in said if v), "")
    if locale.split(".")[0] in {"", "C", "POSIX"}:
        return ""
    for name in [*os.environ.get("LANGUAGE", "").split(":"), locale]:
        code = name.split("_")[0].split(".")[0]
        if code == "en":
            return ""
        if code in {"de", "es", "fr", "pt"}:
            return "pt-BR" if code == "pt" else code
    return ""


def words():
    """A function that says an English sentence of ours in the person's language."""
    file, mine = KEYS_JSON.parent / "keys-words.json", language()
    table = json.loads(file.read_text()) if mine and file.is_file() else {}
    swiss = mine == "de" and any(re.search(r"de_(CH|LI)", os.environ.get(v, "")) for v in ("LC_ALL", "LC_MESSAGES", "LANG"))

    def say(english: str) -> str:
        said = table.get(english, {}).get(mine, english)
        return said.replace("ß", "ss") if swiss else said

    return say


def shortcut_file() -> Path:
    """The person's own; Plasma reads no other (a copy in /etc/xdg does nothing)."""
    return Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "kglobalshortcutsrc"


def live_keys(data: dict) -> dict[str, str]:
    """Action -> key, with a person's own rebinding winning."""
    where = {
        name: (("kwin", meta["kwin"]) if "kwin" in meta else (f"services][{meta['desktop']}.desktop", "_launch"))
        for name, meta in data["actions"].items()
    }
    # Plasma's own, under the key they start with.
    where |= {k["key"]: ("][".join(k["is"][:-1]), k["is"][-1]) for k in data["kept"] if "is" in k}
    found = {name: meta["key"] for name, meta in data["actions"].items() if meta.get("key")}
    found |= {k["key"]: k["key"] for k in data["kept"]}
    parser = configparser.ConfigParser(interpolation=None, delimiters=("=",), strict=False)
    parser.optionxform = str
    parser.read(shortcut_file())
    for name, (section, option) in where.items():
        if name in found and parser.has_option(section, option):
            # Several keys for one thing: the one we list, if it is still among them.
            several = parser.get(section, option).split(",")[0].replace("\\t", "\t").split("\t")
            raw = found[name] if found[name] in several else several[0].strip()
            if raw == "none":
                found.pop(name)
            elif raw:
                # "Meta+Ctrl+1…4" is kept as one key for each number; the first speaks for them.
                front, dots, last = found[name].partition("1…")
                found[name] = raw + dots[1:] + last if dots and raw.endswith("+1") else raw
    return found


def start_guide() -> None:
    subprocess.run(["systemctl", "--user", "start", "tlonix-guide.service"], check=False)
    for _ in range(50):
        r = subprocess.run(["tlonix-guide", "status"], capture_output=True)
        if r.returncode == 0:
            return
        # status may not exist; the socket is the real test
        sock = Path(os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")) / "tlonix-guide" / "guide.sock"
        if sock.exists():
            return
        time.sleep(0.1)


def run_guide(cmd: str) -> None:
    start_guide()
    os.execvp("tlonix-guide", ["tlonix-guide", cmd])


def desktop_exec(desktop_name: str) -> None:
    dirs = os.environ.get("XDG_DATA_DIRS", "/run/current-system/sw/share:/usr/share").split(":")
    for base in dirs:
        path = Path(base) / "applications" / desktop_name
        if not path.is_file():
            continue
        for line in path.read_text().splitlines():
            if line.startswith("Exec="):
                cmd = [c for c in line[5:].split() if not c.startswith("%")]
                if cmd:
                    os.execvp(cmd[0], cmd)
    sys.stderr.write(f"tlonix-keys: no {desktop_name}\n")
    sys.exit(1)


def run_action(name: str) -> None:
    data = load()
    if name not in data["actions"] and name != "sheet":
        sys.stderr.write(f"tlonix-keys: unknown action {name}\n")
        sys.exit(2)
    if name == "virgil":
        run_guide("toggle")
    if name == "virgilSpeak":
        run_guide("listen")
    if name == "sheet":
        show()
        return
    if name == "terminal":
        desktop_exec("tlonix-terminal.desktop")
    if name == "browser":
        browser = subprocess.run(
            ["xdg-settings", "get", "default-web-browser"], capture_output=True, text=True
        )
        desktop = (browser.stdout or "").strip()
        if desktop:
            desktop_exec(desktop if desktop.endswith(".desktop") else desktop + ".desktop")
        os.execvp("xdg-open", ["xdg-open", "https://tlonix.com"])
    if name == "files":
        desktop_exec("org.kde.dolphin.desktop")
    if name == "music":
        desktop_exec("tlonix-music.desktop")
    if name == "settings":
        desktop_exec("systemsettings.desktop")
    if name == "tiles":
        os.execvp("tlonix-tiles", ["tlonix-tiles"])
    if name == "world":
        os.execvp("tlonix-sky", ["tlonix-sky", "world", "next"])
    sys.stderr.write(f"tlonix-keys: {name} did not start\n")
    sys.exit(1)


def table_lines(data: dict) -> list[tuple[str, str, str]]:
    live = live_keys(data)
    say = words()
    rows = []
    for name, meta in data["actions"].items():
        key = live.get(name)
        if key:
            rows.append((say(meta["group"]), key, say(meta["does"])))
    for kept in data["kept"]:
        if kept["key"] in live:
            rows.append((say(kept["group"]), live[kept["key"]], say(kept["does"])))
    return rows


def list_text() -> None:
    data = load()
    for group, key, does in table_lines(data):
        print(f"{key:22} {does}")


def virgil_shows() -> bool:
    """Virgil's own page of the keys, when he is running; he is never started for it."""
    up = subprocess.run(["systemctl", "--user", "--quiet", "is-active", "tlonix-guide.service"], check=False)
    if up.returncode != 0:
        return False
    try:
        return subprocess.run(["tlonix-guide", "keys"], check=False, timeout=5).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def show() -> None:
    if virgil_shows():
        return
    data = load()
    try:
        from PyQt6.QtCore import Qt
        from PyQt6.QtGui import QFont, QKeySequence, QShortcut
        from PyQt6.QtWidgets import (
            QApplication,
            QHeaderView,
            QLabel,
            QTableWidget,
            QTableWidgetItem,
            QVBoxLayout,
            QWidget,
        )
    except ImportError:
        list_text()
        return

    say = words()
    app = QApplication(sys.argv)
    win = QWidget()
    win.setWindowTitle(say("Keys"))
    win.resize(640, 720)
    win.setStyleSheet(
        """
        QWidget { background: #0b0b0e; color: #ededf0; font-family: Inter, sans-serif; }
        QLabel#lead { color: #a4a4ae; }
        QTableWidget { background: #0f0f13; gridline-color: rgba(255,255,255,0.08); border: 0; }
        QHeaderView::section { background: #141418; color: #e8c07a; border: 0; padding: 6px; }
        QTableWidget::item { padding: 4px 8px; }
        """
    )
    layout = QVBoxLayout(win)
    title = QLabel(say("Keys"))
    title.setFont(QFont("Inter", 18))
    lead = QLabel(say("As they are on this computer now. Change one in System Settings, Shortcuts, or in the flake with tlonix.keys."))
    lead.setObjectName("lead")
    lead.setWordWrap(True)
    layout.addWidget(title)
    layout.addWidget(lead)
    rows = table_lines(data)
    table = QTableWidget(len(rows), 3)
    table.setHorizontalHeaderLabels(["", say("Keys"), say("Does")])
    table.verticalHeader().setVisible(False)
    table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
    table.setSelectionMode(QTableWidget.SelectionMode.NoSelection)
    # The keys whole, whatever they are; a long sentence takes a second line.
    for column in (0, 1):
        table.horizontalHeader().setSectionResizeMode(column, QHeaderView.ResizeMode.ResizeToContents)
    table.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeMode.Stretch)
    table.verticalHeader().setSectionResizeMode(QHeaderView.ResizeMode.ResizeToContents)
    for i, (group, key, does) in enumerate(rows):
        table.setItem(i, 0, QTableWidgetItem(group))
        table.setItem(i, 1, QTableWidgetItem(key.replace("+", " + ")))
        table.setItem(i, 2, QTableWidgetItem(does))
    layout.addWidget(table)
    QShortcut(QKeySequence(Qt.Key.Key_Escape), win, activated=win.close)
    win.show()
    sys.exit(app.exec())


def main() -> None:
    args = sys.argv[1:]
    if not args or args[0] in {"show", "sheet"}:
        show()
        return
    if args[0] == "list":
        list_text()
        return
    if args[0] == "run" and len(args) == 2:
        run_action(args[1])
        return
    sys.stderr.write("usage: tlonix-keys [show|list|run ACTION]\n")
    sys.exit(2)


if __name__ == "__main__":
    main()
