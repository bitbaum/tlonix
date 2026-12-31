#!/usr/bin/env bash
# Takes the newest Claude and Grok Bot into claude-desktop.json and
# grok-bot.json, and prints a line for each that moved: "NAME OLD NEW".
#
#   bash distro/pkgs/debs/newest.sh      needs curl, jq, gpg and gpgv
#
# (tests/debs.sh tries it without the internet.)
#
# A maker's list of versions counts only if the maker's own key (keys/) signed
# it. The list holds the checksum, and Nix refuses any other download.
# One maker who does not answer, or whose list is not right, is said and left
# out; the other goes on.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

newest() { # NAME KEY REPOSITORY SUITE
  local name=$1 at=$3/dists/$4 list=main/binary-amd64/Packages
  local dir=$work/$1 sum version file had
  mkdir "$dir"
  curl -fsS --connect-timeout 10 --max-time 30 --retry 2 \
    -o "$dir/Release" "$at/Release" -o "$dir/Release.gpg" "$at/Release.gpg" -o "$dir/Packages" "$at/$list" || return 1
  gpg --homedir "$work" --batch --quiet --dearmor <"$here/keys/$2.asc" >"$dir/key" || return 1
  gpgv --quiet --keyring "$dir/key" "$dir/Release.gpg" "$dir/Release" 2>"$dir/said" || { cat "$dir/said" >&2; return 1; }
  sum=$(sha256sum <"$dir/Packages" | cut -d' ' -f1)
  grep -qE "^ $sum +[0-9]+ $list\$" "$dir/Release" || { echo "$list is not the one that was signed" >&2; return 1; }

  read -r version file sum < <(awk -v name="$name" '
    { sub(/\r$/, "") }
    /^Package: / { is = ($2 == name) }
    /^Version: / { v = $2 }
    /^Filename: / { f = $2 }
    /^SHA256: / { s = $2 }
    /^$/ { if (is) print v, f, s; is = 0 }
    END { if (is) print v, f, s }' "$dir/Packages" | sort -V | tail -n 1) || return 1
  [[ $version =~ ^[0-9]+(\.[0-9]+)+$ && $file =~ ^pool/[A-Za-z0-9._/-]+\.deb$ && $sum =~ ^[0-9a-f]{64}$ ]] || { echo "no version to be read in $list" >&2; return 1; }

  had=$(jq -r .version "$here/$name.json")
  [ "$(printf '%s\n' "$had" "$version" | sort -V | tail -n 1)" != "$had" ] || return 0
  jq -n --arg version "$version" --arg url "$3/$file" --arg sha256 "$sum" '{$version, $url, $sha256}' >"$dir/new.json" || return 1
  mv "$dir/new.json" "$here/$name.json"
  echo "$name $had $version"
}

newest claude-desktop anthropic https://downloads.claude.ai/claude-desktop/apt/stable stable || echo "::warning::Claude's newest version was not found" >&2
newest grok-bot anysphere https://downloads.cursor.com/aptrepo grok-bot || echo "::warning::Grok Bot's newest version was not found" >&2
