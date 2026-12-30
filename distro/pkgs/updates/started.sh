# tlonix-started: has this start got as far as a person needs? The login, or
# Tlonix's desktop, has been there for ten seconds; or somebody has been in
# another desktop for two minutes. Only then does systemd call the version
# good (boot-complete.target); see fell-back.sh for the other case.
#
# A session alone is not enough: one that falls again and again is there for a
# moment too.
set -uo pipefail
there() {
  local id up began
  ps -eo etimes=,comm= | awk '$1 >= 10 && $2 ~ /^\.?(sddm-greeter|plasmashell)/ { found = 1 } END { exit !found }' && return 0
  up=$(cut -d. -f1 /proc/uptime)
  for id in $(loginctl list-sessions --no-legend 2>/dev/null | awk '{ print $1 }'); do
    [ "$(loginctl show-session "$id" -p Class --value)" = user ] || continue
    case "$(loginctl show-session "$id" -p Type --value)" in wayland | x11) ;; *) continue ;; esac
    began=$(loginctl show-session "$id" -p TimestampMonotonic --value)
    [ $((up - ${began:-0} / 1000000)) -ge 120 ] && return 0
  done
  return 1
}
for _ in $(seq "${1:-120}"); do
  if there; then echo "It started"; exit 0; fi
  sleep 5
done
echo "No login and no desktop in ten minutes"
exit 1
