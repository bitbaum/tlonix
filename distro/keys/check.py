#!/usr/bin/env python3
"""Fail if tlonix.keys has a duplicate, or lands on a Plasma default that is not an intended override."""
from __future__ import annotations

import json
import re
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


def each(key: str) -> list[str]:
    """"Meta+Ctrl+1…4" is a key for every desktop, and there can be ten."""
    front, dots, _ = key.partition("1…")
    return [norm(front + n) for n in "1234567890"] if dots else [norm(key)]


def main() -> None:
    scheme = json.loads(Path(sys.argv[1]).read_text())
    resolved = json.loads(Path(sys.argv[2]).read_text())
    errors: list[str] = []

    bound: dict[str, str] = {}
    for action, meta in scheme["actions"].items():
        key = resolved.get(action, meta["key"])
        if key in (None, "", "none"):
            continue
        if ("…" in meta["key"]) != bool(re.search(r"\+1…\d$", key)):
            errors.append(f"{action} is {key}, but has to be written like {meta['key']}")
        for n in each(key):
            if n == "Ctrl+.":
                errors.append(f"{action} still binds Ctrl+., which is no longer a global shortcut")
            if n in bound:
                errors.append(f"{action} and {bound[n]} share {n}")
            bound[n] = action

    plasma = {norm(k) for k in scheme["plasmaDefaults"]}
    overrides = {norm(o["key"]) for o in scheme["overrides"]}
    for n, action in bound.items():
        if n in plasma and n not in overrides:
            errors.append(f"{action} takes {n}, which Plasma already uses")

    # The keys inside the tiles are ours to give, so they may not be Plasma's either.
    seen: set[str] = set()
    for tile in (k for k in scheme["kept"] if k.get("only") == "tlonix"):
        n = norm(tile["key"])
        if n in seen or n in plasma:
            errors.append(f"{tile['does']} takes {tile['key']}, which is already used")
        seen.add(n)

    kept = {n for k in scheme["kept"] for n in each(k["key"])}
    for n, action in bound.items():
        if n in kept and n not in overrides:
            errors.append(f"{action} takes {n}, which Tlonix lists as a kept Plasma key")

    if errors:
        print("\n".join(errors))
        sys.exit(1)
    print(f"ok  {len(set(bound.values()))} Tlonix keys, no duplicate, no unintended Plasma clash")


if __name__ == "__main__":
    main()
