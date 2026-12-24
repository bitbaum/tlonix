# tlonix-fell-back ENTRIES: after a start, whether the newest version was given
# up by the start menu. systemd-boot counts the starts of a new version in the
# name of its entry; "+0-3" means that three did not get as far as the login,
# and that it is not chosen any more (boot.loader.systemd-boot.bootCounting).
#
# Then the version that runs is the machine's again, nobody is told that an
# update is ready, and it is written down for the notice. It is not tried
# again until something newer is there. (The profile is asked, not
# pending.json: "Use it now" clears that one, and the first start that fails
# can come after it.)
set -euo pipefail
entries=$1
state="${STATE_DIRECTORY:-/var/lib/tlonix/update}"
profile="${TLONIX_PROFILE:-/nix/var/nix/profiles/system}"
booted=$(readlink -f "${TLONIX_BOOTED_SYSTEM:-/run/booted-system}")

waited=$(readlink -f "$profile") || exit 0
[ "$waited" != "$booted" ] || exit 0
given_up=""
for entry in "$entries"/nixos-*+0*.conf; do
  [ -e "$entry" ] || continue
  if grep -qF "init=$waited/init" "$entry"; then given_up=$entry; fi
done
[ -n "$given_up" ] || exit 0

echo "$waited did not start; $booted runs"
name=$(basename "$profile")
number=$(find "$(dirname "$profile")" -maxdepth 1 -name "$name-*-link" -printf '%f\n' \
  | sed -nE "s/^$name-([0-9]+)-link$/\1/p" | sort -rn \
  | while read -r n; do if [ "$(readlink -f "$profile-$n-link")" = "$booted" ]; then echo "$n"; break; fi; done)
[ -z "$number" ] || nix-env -p "$profile" --switch-generation "$number"
rm -f "$state/pending.json"
tlonix-update-note failed boot
