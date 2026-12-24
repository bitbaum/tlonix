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
# The molecules that drift among the stars come the same way: the site's
# js/molecules-data.js (real structures, made there with RDKit) becomes the
# wallpaper's contents/ui/molecules.js, keeping what is drawn: each one
# under its Latin name, its atoms in three dimensions and its bonds.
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

molecules="$src/../js/molecules-data.js"
if test -f "$molecules"; then
  node --no-warnings - "$molecules" "$src/../i18n" > "$here/../pkgs/sky/package/contents/ui/molecules.js" <<'JS'
const fs = require("node:fs");
const M = new Function(fs.readFileSync(process.argv[2], "utf8") + "; return MOLECULES;")();
const called = (en) => {
  const key = require("node:crypto").createHash("sha1").update(en).digest("hex").slice(0, 10), out = {};
  for (const l of ["de", "es", "fr", "pt-BR"]) {
    const w = JSON.parse(fs.readFileSync(`${process.argv[3]}/${l}.json`, "utf8"))[key];
    if (w && w !== en) out[l] = w;
  }
  return out;
};
const r2 = (v) => Math.round(v * 100) / 100;
const out = [".pragma library",
  "// The molecules that drift among the stars: real structures, each under its name.",
  "// Made by distro/worlds/sync.sh from the website's js/molecules-data.js (generated there with RDKit).",
  "// Do not edit by hand. el: each atom's element; xyz: the atoms in three dimensions, in bond lengths,",
  "// about their centre; ext: the farthest atom from it; bonds: [atom, atom, order];",
  "// names: what it is called in the site's other languages, where that differs.",
  "var MOLECULES = {"];
for (const m of Object.values(M)) {
  const ids = Object.keys(m.atoms), n = ids.length, index = Object.fromEntries(ids.map((id, i) => [id, i]));
  const c = [0, 1, 2].map((k) => m.xyz.reduce((a, p) => a + p[k] / n, 0));
  const xyz = m.xyz.map((p) => p.map((v, k) => r2(v - c[k])));
  const ext = r2(Math.max(...xyz.map((p) => Math.hypot(...p))));
  const el = ids.map((id) => id.match(/^[A-Z][a-z]?/)[0]);
  const bonds = m.bonds.map(([a, b, o]) => [index[a], index[b], o || 1]);
  const names = called(m.name);
  out.push(`    ${JSON.stringify(m.name)}: { ${Object.keys(names).length ? `names: ${JSON.stringify(names)}, ` : ""}ext: ${ext}, el: ${JSON.stringify(el)},`,
    `        xyz: ${JSON.stringify(xyz)},`, `        bonds: ${JSON.stringify(bonds)} },`);
}
out.push("};");
console.log(out.join("\n"));
JS
fi

# The registry is generated from the manifests that are now here.
(cd "$here" && node --no-warnings tools/build.mjs >/dev/null)
echo "$n Worlds: $(cd "$here" && ls -d */ | grep -v -e '^lib/$' -e '^tools/$' -e '^qml/$' | tr -d / | tr '\n' ' ')"
