#!/usr/bin/env bash
# Everything the flake offers for one kind of computer, evaluated and not built:
# a mistake in the module or a package stops here, and so does a package that
# would have to be built only to be read.
#
#   bash distro/ci/evaluate.sh x86_64-linux      needs jq
#
# Each package and each check in a process of its own, two at a time, and not
# `nix flake check --no-build`: that keeps all it has read. By 2026-12-31 it took
# 15.9 GB of the 16 a GitHub machine has, and twice it never ended. Each line
# says what one took, so that the next one to grow too large can be seen coming.
set -euo pipefail
SYSTEM=$1
TOOK=$(mktemp -d)
export SYSTEM TOOK

one() { # KIND.SYSTEM.NAME
  if ! NIX_SHOW_STATS=1 NIX_SHOW_STATS_PATH="$TOOK/$1" nix eval --read-only --no-eval-cache \
    --option allow-import-from-derivation false --raw ".#$1.drvPath" >/dev/null; then
    echo "::error::$1 does not evaluate"
    return 1
  fi
  jq -r --arg name "$1" '"\(.gc.heapSize / 1e8 | round / 10) GB, \(.cpuTime | round) s: \($name)"' "$TOOK/$1"
}
export -f one

for kind in packages checks; do
  nix eval --json ".#$kind.$SYSTEM" --apply builtins.attrNames | jq -r --arg kind "$kind.$SYSTEM" '.[] | "\($kind).\(.)"'
done | xargs -P 2 -I{} bash -c 'one {}'
for rest in "apps.$SYSTEM" templates; do nix eval --json ".#$rest" >/dev/null; done
