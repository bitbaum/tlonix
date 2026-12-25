#!/usr/bin/env bash
# The Worlds the desktop draws, copied from where they are written.
#
#   distro/worlds/sync.sh <path to the site repository's worlds/ folder>
#
# A World is written once, in the website's repository (its worlds/ folder
# holds the engine, the specification SPEC.md and the authoring guide), and
# drawn in two places: by the site in a browser and by the Tlonix Sky
# wallpaper on a desktop. This folder is the desktop's copy, pinned: the
# wallpaper is built from exactly these files (distro/pkgs/sky/default.nix),
# so a build never reaches outside this repository.
#
# What is copied: the shared shader library, the build tool, the rule for
# today's World, and every World whose manifest says "registered", with its
# preview. Nothing else: no site runtime, no drafts, no documentation.
#
# The stars, the figures, the planets and the molecules are the website's too:
# `node scripts/wallpaper-data.mjs` carries them over, from this repository.
# After syncing, `nix build .#sky` and `nix flake check` are the verdict.
set -euo pipefail

src=${1:?"give the path of the worlds/ folder to copy from"}
here=$(cd "$(dirname "$0")" && pwd)
test -f "$src/tools/build.mjs" || { echo "$src is not a worlds/ folder (no tools/build.mjs)" >&2; exit 1; }

# Everything here but this script is replaced.
find "$here" -mindepth 1 -maxdepth 1 ! -name sync.sh -exec rm -rf {} +

mkdir -p "$here/lib" "$here/tools" "$here/qml"
cp "$src"/lib/*.glsl "$src"/lib/*.frag "$src"/lib/*.js "$here/lib/"
cp "$src/tools/build.mjs" "$src/tools/qml-parity.mjs" "$src/tools/qt.mjs" "$here/tools/"
cp "$src/index.js" "$here/"
cp "$src/qml/SkyState.js" "$src/qml/WorldEffect.qml" "$here/qml/"

n=0
for manifest in "$src"/*/manifest.json; do
  dir=$(dirname "$manifest"); id=$(basename "$dir")
  grep -q '"status": "registered"' "$manifest" || continue
  mkdir -p "$here/$id"
  cp "$manifest" "$dir/world.frag" "$dir/preview.jpg" "$here/$id/"
  if test -f "$dir/bake.frag"; then cp "$dir/bake.frag" "$here/$id/"; fi
  n=$((n + 1))
done

# The registry is generated from the manifests that are now here.
(cd "$here" && node --no-warnings tools/build.mjs >/dev/null)
echo "$n Worlds: $(cd "$here" && ls -d */ | grep -v -e '^lib/$' -e '^tools/$' -e '^qml/$' | tr -d / | tr '\n' ' ')"
