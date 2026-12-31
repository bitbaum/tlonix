# Moving Claude and Grok Bot on (pkgs/debs/newest.sh), without the internet: a
# folder stands in for the makers' servers, and keys made here for theirs.
# What a maker signed is taken. Nothing else is, and never an older version.
#
#   debs=distro/pkgs/debs bash distro/tests/debs.sh      needs gnupg and jq
set -uo pipefail
work=$(mktemp -d)
trap 'gpgconf --homedir "$work/ring" --kill all; rm -rf "$work"' EXIT
failures=0
is() { # <description> <is> <should be>
  if [ "$2" = "$3" ]; then
    echo "ok    $1"
  else
    echo "FAIL  $1: '$2', wanted '$3'"
    failures=$((failures + 1))
  fi
}

export SERVED=$work/served
mkdir -m 700 "$work/ring"
mkdir "$work/bin"
cat >"$work/bin/curl" <<'SH'
#!/bin/sh
while [ $# -gt 0 ]; do
  case $1 in
    -o) file=$2 && shift ;;
    https://*) cp "$SERVED/${1#https://}" "$file" 2>/dev/null || exit 22 ;;
  esac
  shift
done
SH
chmod +x "$work/bin/curl"

key() { gpg --homedir "$work/ring" --batch --quiet "$@" 2>/dev/null; }
for who in maker stranger; do key --passphrase '' --quick-generate-key "$who@localhost" ed25519 sign never; done

claude=downloads.claude.ai/claude-desktop/apt/stable
grok=downloads.cursor.com/aptrepo
checksum=$(printf 'the app' | sha256sum | cut -d' ' -f1)

# What a maker offers: serve <repository> <suite> <app> <who signs> <version>...
# As with the real ones, Claude's list can be asked for by its checksum too.
serve() {
  local suite=$2 app=$3 who=$4 version sum at=$SERVED/$1/dists/$2 list=main/binary-amd64
  shift 4
  mkdir -p "$at/$list/by-hash/SHA256"
  for version in "$@"; do
    printf 'Package: %s\nVersion: %s\nArchitecture: amd64\nFilename: pool/%s_%s_amd64.deb\nSize: 7\nSHA256: %s\n\n' "$app" "$version" "$app" "$version" "$checksum"
  done >"$at/$list/Packages"
  sum=$(sha256sum <"$at/$list/Packages" | cut -d' ' -f1)
  {
    echo "Suite: $suite"
    if [ "$app" = claude-desktop ]; then
      echo "Acquire-By-Hash: yes"
      cp "$at/$list/Packages" "$at/$list/by-hash/SHA256/$sum"
    fi
    printf 'SHA256:\n %s %s %s/Packages\n' "$sum" "$(wc -c <"$at/$list/Packages")" "$list"
  } >"$at/Release"
  key --yes --local-user "$who@localhost" --armor --detach-sign -o "$at/Release.gpg" "$at/Release"
}

# Both apps as Tlonix has them, at version 1.9.0 and with the maker's key.
here() {
  rm -rf "$work/debs" "$SERVED"
  mkdir -p "$work/debs/keys"
  cp "$debs/newest.sh" "$work/debs/"
  for app in claude-desktop grok-bot; do echo '{ "version": "1.9.0" }' >"$work/debs/$app.json"; done
  for maker in "$debs"/keys/*.asc; do key --export --armor maker@localhost >"$work/debs/keys/$(basename "$maker")"; done
  serve $claude stable claude-desktop maker 1.9.0
  serve $grok grok-bot grok-bot maker 1.9.0
}
newest() { PATH="$work/bin:$PATH" bash "$work/debs/newest.sh" 2>"$work/said"; }
has() { jq -r .version "$work/debs/$1.json"; }

here
is "nothing newer: nothing moves" "$(newest)" ""
is "and nothing is wrong" "$(cat "$work/said")" ""

serve $claude stable claude-desktop maker 1.10.0 1.9.0 1.9.12
is "the newest is taken, by its number and not by its place" "$(newest)" "claude-desktop 1.9.0 1.10.0"
is "with its address and its checksum" "$(jq -c . "$work/debs/claude-desktop.json")" \
  "{\"version\":\"1.10.0\",\"url\":\"https://$claude/pool/claude-desktop_1.10.0_amd64.deb\",\"sha256\":\"$checksum\"}"
is "once" "$(newest)" ""

here
serve $claude stable claude-desktop stranger 2.0.0
serve $grok grok-bot grok-bot maker 2.0.0
is "a list somebody else signed is not taken, and the other app goes on" "$(newest)" "grok-bot 1.9.0 2.0.0"
is "it is said" "$(grep -c '^::warning::Claude' "$work/said")" 1
is "Claude stays" "$(has claude-desktop)" 1.9.0

here
cp "$SERVED/$claude/dists/stable/main/binary-amd64/Packages" "$work/before"
serve $claude stable claude-desktop maker 2.0.0
cp "$work/before" "$SERVED/$claude/dists/stable/main/binary-amd64/Packages"
is "minutes after a release, when the list of that name is still the old one, the signed one is taken" "$(newest)" "claude-desktop 1.9.0 2.0.0"

here
serve $claude stable claude-desktop maker 2.0.0
serve $grok grok-bot grok-bot maker 2.0.0
sed -i 's/2\.0\.0/3.0.0/' "$SERVED/$claude"/dists/stable/main/binary-amd64/by-hash/SHA256/* "$SERVED/$grok/dists/grok-bot/main/binary-amd64/Packages"
is "a list changed after it was signed is not taken" "$(newest)" ""
is "it is said, for both" "$(grep -c '^::warning::' "$work/said")" 2

here
serve $claude stable claude-desktop maker 1.8.0
is "never back to an older one" "$(newest)" ""
is "and that is nothing to warn of" "$(cat "$work/said")" ""

here
serve $claude stable claude-desktop maker '2.0.0;id'
is "a version that is not a number goes nowhere" "$(newest)$(has claude-desktop)" 1.9.0

here
rm -r "${SERVED:?}/downloads.claude.ai"
serve $grok grok-bot grok-bot maker 2.0.0
is "a maker who does not answer holds up nobody" "$(newest)" "grok-bot 1.9.0 2.0.0"

[ "$failures" = 0 ] || { echo "$failures failed"; exit 1; }
echo "all of it"
