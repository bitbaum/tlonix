#!/usr/bin/env python3
"""Write keys.json, KEYS.md and the HTML table from scheme.json and a resolved key map.

  render.py SCHEME RESOLVED OUTDIR

RESOLVED is a JSON object of action -> key or null, after tlonix.keys.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path


def kbd(key: str) -> str:
    parts = key.replace("PgUp", "PgUp").split("+")
    pretty = {
        "Return": "Enter",
        "PgUp": "PgUp",
        "PgDown": "PgDn",
        "Left": "←",
        "Right": "→",
        "Up": "↑",
        "Down": "↓",
    }
    return " ".join(f"<kbd>{pretty.get(p, p)}</kbd>" for p in parts)


def rows_html(scheme: dict, resolved: dict) -> str:
    lines = []
    for action, meta in scheme["actions"].items():
        key = resolved.get(action, meta["key"])
        if not key:
            continue
        lines.append(f'      <tr data-tlonix-key="{action}"><th scope="row">{kbd(key)}</th><td>{meta["does"]}</td></tr>')
    for kept in scheme["kept"] + scheme["tiles"]:
        lines.append(f'      <tr><th scope="row">{kbd(kept["key"])}</th><td>{kept["does"]}</td></tr>')
    return "\n".join(lines)


def markdown(scheme: dict, resolved: dict) -> str:
    out = [
        "# Keys",
        "",
        "Generated from `distro/keys/scheme.json` and `tlonix.keys`. Do not edit by hand.",
        "",
        f"Verified against Plasma 6 sources on {scheme['verified']}.",
        "",
        "| Keys | Action |",
        "| --- | --- |",
    ]
    for action, meta in scheme["actions"].items():
        key = resolved.get(action, meta["key"])
        if key:
            out.append(f"| `{key}` | {meta['does']} |")
    for kept in scheme["kept"] + scheme["tiles"]:
        out.append(f"| `{kept['key']}` | {kept['does']} |")
    out += [
        "",
        "Ctrl+. is not a global shortcut. It still opens the guide on the website.",
        "",
        "Spectacle still opens with Print. Meta+Shift+S opens Settings; Spectacle's alternative Meta+Shift+S is unbound so the two do not fight.",
        "",
    ]
    return "\n".join(out)


def main() -> None:
    scheme = json.loads(Path(sys.argv[1]).read_text())
    resolved = json.loads(Path(sys.argv[2]).read_text())
    out = Path(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    payload = {
        "actions": {
            name: {**meta, "key": resolved.get(name, meta["key"])}
            for name, meta in scheme["actions"].items()
        },
        "kept": scheme["kept"],
        "tiles": scheme["tiles"],
        "overrides": scheme["overrides"],
        "removed": scheme["removed"],
        "verified": scheme["verified"],
    }
    (out / "keys.json").write_text(json.dumps(payload, indent=2) + "\n")
    (out / "KEYS.md").write_text(markdown(scheme, resolved))
    (out / "keys-rows.html").write_text(rows_html(scheme, resolved) + "\n")


if __name__ == "__main__":
    main()
