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
state="${TLONIX_UPDATE_DIR:-/var/lib/tlonix/update}"
mkdir -p "$state"
exec 9>>"$state/lock"
flock -w 7200 9 || { echo "An update is still being built: another time"; exit 1; }
# There while the start menu may still name a system that went.
menu_old="$state/menu-old"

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

if [ "${#gone[@]}" -gt 0 ]; then
  echo "Of $n systems these go: ${gone[*]}"
  touch "$menu_old"
  nix-env -p "$profile" --delete-generations "${gone[@]}"
else
  echo "All $n systems stay"
fi
# If this fails, so does the sweep, this week and the next, until it worked.
if [ -e "$menu_old" ]; then
  "$profile/bin/switch-to-configuration" boot
  rm "$menu_old"
fi
