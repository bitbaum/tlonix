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


def shortcut_files() -> list[Path]:
    home = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
    return [Path("/etc/xdg/kglobalshortcutsrc"), home / "kglobalshortcutsrc"]


def live_keys(data: dict) -> dict[str, str]:
    """Action -> key, with a person's own rebinding winning."""
    by_desktop = {meta["desktop"] + ".desktop": name for name, meta in data["actions"].items()}
    found = {name: meta["key"] for name, meta in data["actions"].items() if meta.get("key")}
    parser = configparser.ConfigParser(interpolation=None)
    parser.optionxform = str
    for path in shortcut_files():
        if not path.is_file():
            continue
        parser.read(path)
        for section in parser.sections():
            desktop = section.split("]")[-1].lstrip("[") if "]" in section else section
            if desktop in by_desktop and parser.has_option(section, "_launch"):
                raw = parser.get(section, "_launch").split(",")[0].split("\t")[0].strip()
                action = by_desktop[desktop]
                if raw and raw != "none":
                    found[action] = raw
                elif raw == "none":
                    found.pop(action, None)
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
    rows = []
    for name, meta in data["actions"].items():
        key = live.get(name)
        if key:
            rows.append((meta["group"], key, meta["does"]))
    for kept in data["kept"] + data["tiles"]:
        rows.append((kept["group"], kept["key"], kept["does"]))
    return rows


def list_text() -> None:
    data = load()
    for group, key, does in table_lines(data):
        print(f"{key:22} {does}")


def show() -> None:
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

    app = QApplication(sys.argv)
    win = QWidget()
    win.setWindowTitle("Keys")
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
    title = QLabel("Keys")
    title.setFont(QFont("Inter", 18))
    lead = QLabel("As they are on this computer now. Change one in System Settings, Shortcuts, or in the flake with tlonix.keys.")
    lead.setObjectName("lead")
    lead.setWordWrap(True)
    layout.addWidget(title)
    layout.addWidget(lead)
    rows = table_lines(data)
    table = QTableWidget(len(rows), 3)
    table.setHorizontalHeaderLabels(["", "Keys", "Does"])
    table.verticalHeader().setVisible(False)
    table.setEditTriggers(QTableWidget.EditTrigger.NoEditTriggers)
    table.setSelectionMode(QTableWidget.SelectionMode.NoSelection)
    table.horizontalHeader().setSectionResizeMode(2, QHeaderView.ResizeMode.Stretch)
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
