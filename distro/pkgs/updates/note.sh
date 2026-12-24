# tlonix-update-note RESULT [WHY]: how the updates are going, in one file
# (/var/lib/tlonix/update/state.json), read by `tlonix status`, `tlonix doctor`
# and the notice that says it once.
#
#   ok                     up to date, or ready for the next start
#   waiting WHY            battery, metered, network
#   failed WHY             flake, look, build, space, network, install, boot
#   same                   nothing new since the last look: ok, too
#
# With one exception: a version that did not start (failed boot) stays said
# until there is another one.
#
# "since" is when it last stopped going well; "good" is when it last did.
set -euo pipefail
file="${STATE_DIRECTORY:-/var/lib/tlonix/update}/state.json"
was=$(jq -c 'objects' "$file" 2>/dev/null) || was=""
[ -n "$was" ] || was='{}'
result=$1 why="${2:-}"
case "$result:$(jq -r '.why // ""' <<<"$was")" in
  same:boot | waiting:boot) result=failed why=boot ;;
  same:*) result=ok ;;
esac
jq -n --argjson was "$was" --arg now "$(date -Is)" --arg result "$result" --arg why "$why" \
  '{tried: $now, result: $result, why: $why,
    since: (if $result == "ok" then null else $was.since // $now end),
    good: (if $result == "ok" then $now else $was.good end)}' >"$file.new"
chmod 644 "$file.new"
mv "$file.new" "$file"
