#!/usr/bin/env python3
"""How much an app adds to a Tlonix machine, for the sizes in guide/apps.json.

    app-size.py --have paths.json [--nixpkgs FOLDER] ATTR...

Asks NixOS's cache for the size of each app and of everything it needs, and
leaves out what a machine has already. Nothing is installed or downloaded but
the descriptions (.narinfo). --have is a JSON list of store paths a machine has:

    nix eval --json --impure --expr 'let f = builtins.getFlake (toString ./.); in
      map toString (f.inputs.nixpkgs.lib.nixosSystem { system = "x86_64-linux";
        modules = [ f.nixosModules.tlonix { tlonix.enable = true; } ];
      }).config.environment.systemPackages'

Run by hand when a size is written or doubted. A path the cache does not have
(Tlonix's own, a closed program) is named, and not counted.
"""
import argparse
import json
import re
import subprocess
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ap = argparse.ArgumentParser()
ap.add_argument("--have", required=True)
ap.add_argument("--nixpkgs", default="<nixpkgs>")
ap.add_argument("attr", nargs="+", help="an attribute, or several that come together: ardour+qpwgraph")
a = ap.parse_args()

seen = {}


def info(name):
    """The sizes (on the disk, to download) and the references of one path."""
    for again in (4, 3, 2, 1, 0):
        try:
            with urllib.request.urlopen(f"https://cache.nixos.org/{name[:32]}.narinfo", timeout=30) as r:
                text = r.read().decode()
            break
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                return name, None
            if not again:
                raise
        except OSError:
            if not again:
                raise
        time.sleep(3)
    f = dict(line.split(": ", 1) for line in text.splitlines() if ": " in line)
    return name, (int(f["NarSize"]), int(f["FileSize"]), f.get("References", "").split())


def closure(paths, pool):
    todo = {p.removeprefix("/nix/store/").split("/")[0] for p in paths}
    out = set()
    while todo:
        for name, i in pool.map(info, [n for n in todo if n not in seen]):
            seen[name] = i
        out |= todo
        todo = {r for n in todo if seen[n] for r in seen[n][2]} - out
    return out


def outputs(attr):
    if not re.fullmatch(r"[\w.+-]+", attr):
        raise SystemExit(f"not a name: {attr}")
    nix = f"""let p = import {a.nixpkgs} {{ system = "x86_64-linux"; config.allowUnfree = true; }};
      x = p.lib.getAttrFromPath (p.lib.splitString "." "{attr}") p;
      in map (o: x.${{o}}.outPath) (x.meta.outputsToInstall or [ "out" ])"""
    return json.loads(subprocess.check_output(["nix-instantiate", "--eval", "--strict", "--json", "-E", nix]))


with ThreadPoolExecutor(24) as pool:
    have = closure(json.load(open(a.have)), pool)
    known = sum(seen[n][0] for n in have if seen[n])
    print(f"a machine has {len(have)} paths, {known / 1e9:.1f} GB of them in the cache")
    for attrs in a.attr:
        new = closure([p for attr in attrs.split("+") for p in outputs(attr)], pool) - have
        gone = [n for n in new if not seen[n]]
        disk, down = (sum(seen[n][i] for n in new if seen[n]) / 1e6 for i in (0, 1))
        print(f"{attrs:42} {disk:6.0f} MB more on the disk, {down:5.0f} MB to download" + (f"   not in the cache: {' '.join(gone)}" if gone else ""))
