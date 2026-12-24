# tlonix-fell-back ENTRIES: after a start, whether the update that waited was
# given up by the start menu. systemd-boot counts the starts of a new version
# in the name of its entry; "+0-3" means that three did not get as far as the
# login, and that it is not chosen any more (boot.loader.systemd-boot.bootCounting).
#
# Then the version that runs is the machine's again, nobody is told that an
# update is ready, and it is written down for the notice. It is not tried
# again until something newer is there.
set -euo pipefail
entries=$1
state="${STATE_DIRECTORY:-/var/lib/tlonix/update}"
profile="${TLONIX_PROFILE:-/nix/var/nix/profiles/system}"
booted=$(readlink -f "${TLONIX_BOOTED_SYSTEM:-/run/booted-system}")

[ -s "$state/pending.json" ] || exit 0
waited=$(jq -r '.system // ""' "$state/pending.json")
if [ -z "$waited" ] || [ "$waited" = "$booted" ]; then exit 0; fi
given_up=""
for entry in "$entries"/nixos-*+0*.conf; do
  [ -e "$entry" ] || continue
  if grep -qF "init=$waited/init" "$entry"; then given_up=$entry; fi
done
[ -n "$given_up" ] || exit 0

echo "$waited did not start; $booted runs"
if [ "$(readlink -f "$profile")" = "$waited" ]; then
  number=$(find "$(dirname "$profile")" -maxdepth 1 -name "$(basename "$profile")-*-link" -printf '%f\n' \
    | sed -nE "s/^$(basename "$profile")-([0-9]+)-link$/\1/p" | sort -rn \
    | while read -r n; do if [ "$(readlink -f "$profile-$n-link")" = "$booted" ]; then echo "$n"; break; fi; done)
  [ -z "$number" ] || nix-env -p "$profile" --switch-generation "$number"
fi
rm -f "$state/pending.json"
tlonix-update-note failed boot
