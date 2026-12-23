#!/usr/bin/env python3
"""Fail if tlonix.keys has a duplicate, or lands on a Plasma default that is not an intended override."""
from __future__ import annotations

import json
import sys
from pathlib import Path


def norm(key: str) -> str:
    parts = [p.strip() for p in key.replace("Enter", "Return").split("+") if p.strip()]
    mods = []
    rest = []
    for p in parts:
        low = p.lower()
        if low in {"meta", "super", "mod4"}:
            mods.append("Meta")
        elif low in {"ctrl", "control"}:
            mods.append("Ctrl")
        elif low == "alt":
            mods.append("Alt")
        elif low == "shift":
            mods.append("Shift")
        else:
            rest.append(p)
    order = ["Meta", "Ctrl", "Alt", "Shift"]
    mods = [m for m in order if m in mods]
    return "+".join(mods + rest)


def main() -> None:
    scheme = json.loads(Path(sys.argv[1]).read_text())
    resolved = json.loads(Path(sys.argv[2]).read_text())
    errors: list[str] = []

    bound: dict[str, str] = {}
    for action, meta in scheme["actions"].items():
        key = resolved.get(action, meta["key"])
        if key in (None, "", "none"):
            continue
        n = norm(key)
        if n == "Ctrl+.":
            errors.append(f"{action} still binds Ctrl+., which is no longer a global shortcut")
        if n in bound:
            errors.append(f"{action} and {bound[n]} share {key}")
        bound[n] = action

    # The keys among tiles are fixed: nothing of ours or Plasma's may be on them.
    plasma = {norm(k) for k in scheme["plasmaDefaults"]}
    overrides = {norm(o["key"]) for o in scheme["overrides"]}
    for n, action in bound.items():
        if n in plasma and n not in overrides:
            errors.append(f"{action} takes {n}, which Plasma already uses")

    for tile in scheme["tiles"]:
        n = norm(tile["key"])
        if n in bound:
            errors.append(f"{tile['does']} and {bound[n]} share {tile['key']}")
        if n in plasma:
            errors.append(f"{tile['does']} takes {tile['key']}, which Plasma already uses")
        bound[n] = tile["kwin"]

    kept = {norm(k["key"]) for k in scheme["kept"]}
    for n, action in bound.items():
        if n in kept and n not in overrides:
            errors.append(f"{action} takes {n}, which Tlonix lists as a kept Plasma key")

    if errors:
        print("\n".join(errors))
        sys.exit(1)
    print(f"ok  {len(bound)} Tlonix keys, no duplicate, no unintended Plasma clash")


if __name__ == "__main__":
    main()
