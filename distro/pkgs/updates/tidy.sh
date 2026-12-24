# tlonix-tidy: before the disk is swept (nix-gc.service), which of the earlier
# systems may go.
#
# Kept: the one that runs, the one the computer started with, the one the next
# start uses, the newest three whatever their age, and every one younger than
# two weeks. (Nix's own --delete-older-than asks only for the age: a computer
# that ran one version for weeks while a newer one waited would lose the only
# one known to start.) What stays in the start menu is written again before
# anything leaves the disk, so that every line in it can start.
set -euo pipefail
profile="${TLONIX_PROFILE:-/nix/var/nix/profiles/system}"
newest=3
days=14

# Not while an update is being put in place.
if [ -d "${TLONIX_UPDATE_DIR:-/var/lib/tlonix/update}" ]; then
  exec 9>>"${TLONIX_UPDATE_DIR:-/var/lib/tlonix/update}/lock"
  flock -w 7200 9 || { echo "An update is still being built: another time"; exit 1; }
fi

in_use=" $(readlink -f "$profile") $(readlink -f "${TLONIX_CURRENT_SYSTEM:-/run/current-system}") $(readlink -f "${TLONIX_BOOTED_SYSTEM:-/run/booted-system}") "
cutoff=$(($(date +%s) - days * 86400))
n=0
gone=()
while read -r number; do
  link="$profile-$number-link"
  n=$((n + 1))
  [ "$n" -gt "$newest" ] || continue
  [ "$(stat -c %Y "$link")" -lt "$cutoff" ] || continue
  case "$in_use" in *" $(readlink -f "$link") "*) continue ;; esac
  gone+=("$number")
done < <(find "$(dirname "$profile")" -maxdepth 1 -name "$(basename "$profile")-*-link" -printf '%f\n' \
  | sed -nE "s/^$(basename "$profile")-([0-9]+)-link$/\1/p" | sort -rn)

if [ "${#gone[@]}" = 0 ]; then
  echo "All $n systems stay"
  exit 0
fi
echo "Of $n systems these go: ${gone[*]}"
nix-env -p "$profile" --delete-generations "${gone[@]}"
"$profile/bin/switch-to-configuration" boot
