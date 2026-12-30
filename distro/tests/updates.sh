# The updater itself, run without a machine: the very script of
# tlonix-update.service and the small programs beside it, against a store and
# a system profile of its own. Nix's own nix-env does the real thing there; a
# stand-in answers for `nix flake update` and `nix build`, and "a system" is a
# folder whose switch-to-configuration writes down how it was called.
#
#   updater=<the service's script> programs=<pkgs/updates> bash distro/tests/updates.sh
#
# (tests/updates.nix does it on a machine, with systemd-boot and restarts.)
set -uo pipefail
work=$(mktemp -d)
trap 'chmod -R u+w "$work"; rm -rf "$work"' EXIT
failures=0
pass() { echo "ok    $*"; }
fail() {
  echo "FAIL  $*"
  failures=$((failures + 1))
}
is() { # <description> <is> <should be>
  if [ "$2" = "$3" ]; then pass "$1"; else fail "$1: '$2', wanted '$3'"; fi
}

export WORK=$work HOME="$work/home" TZ=UTC
export NIX_STORE_DIR="$work/nix/store" NIX_STATE_DIR="$work/nix/var" NIX_LOG_DIR="$work/nix/log" NIX_CONF_DIR="$work/nix/etc" NIX_REMOTE=""
export NIX_CONFIG="build-users-group =
sandbox = false"
state=$work/state
export STATE_DIRECTORY=$state TLONIX_UPDATE_DIR=$state
export TLONIX_PROFILE="$work/profiles/system" TLONIX_CURRENT_SYSTEM="$work/current" TLONIX_BOOTED_SYSTEM="$work/booted"
mkdir -p "$HOME" "$state" "$work/profiles" "$work/bin" "$work/machine" "$NIX_STORE_DIR" "$NIX_CONF_DIR"

# A system: `system 3` prints the path of the third one.
system() {
  local s="$work/make/system-$1"
  if [ ! -e "$s" ]; then
    mkdir -p "$s/bin"
    printf '#!/bin/sh\necho "system %s $1" >>"%s/switched"\n[ ! -e "%s/boot-is-full" ]\n' "$1" "$work" "$work" >"$s/bin/switch-to-configuration"
    chmod +x "$s/bin/switch-to-configuration"
  fi
  nix-store --add "$s"
}
real_nix=$(command -v nix)
cat >"$work/bin/nix" <<STUB
#!/bin/sh
echo "nix \$*" >>"$work/log"
case "\$1 \$2" in
  "flake update")
    [ ! -e "$work/no-answer" ] || exit 1
    cp "$work/newest" "$work/machine/flake.lock" ;;
  "build "*)
    [ ! -e "$work/meanwhile" ] || cp "$work/meanwhile" "$work/machine/flake.lock"
    [ ! -e "$work/broken" ] || exit 1
    [ ! -e "$work/slow" ] || sleep 60
    cat "$work/builds" ;;
  "store diff-closures") echo "firefox: 147.0 → 147.0.1, +12.0 KiB" ;;
  *) exec "$real_nix" "\$@" ;;
esac
STUB
cat >"$work/bin/busctl" <<'STUB'
#!/bin/sh
case "$*" in
  *Metered) echo "u $(cat "$WORK/metered" 2>/dev/null || echo 4)" ;;
  *State) echo "u $(cat "$WORK/network" 2>/dev/null || echo 70)" ;;
esac
STUB
printf '#!/bin/sh\n[ ! -e "$WORK/on-battery" ]\n' >"$work/bin/systemd-ac-power"
# (Not root here: the folder's owner is who runs this.)
printf '#!/bin/sh\nshift 3\nexec "$@"\n' >"$work/bin/runuser"
chmod +x "$work"/bin/*
export PATH="$work/bin:$programs/bin:$PATH"

sed -e "s|/var/lib/tlonix/update|$state|g" -e "s|/nix/var/nix/profiles/system|$TLONIX_PROFILE|g" \
  -e "s|/run/current-system|$work/current|g" -e "s|/run/booted-system|$work/booted|g" \
  -e "s|^dir=.*|dir=$work/machine|" -e "s|/nix/store |$NIX_STORE_DIR |" "$updater" >"$work/updater"
grep -q "^dir=$work/machine" "$work/updater" || fail "the script was not pointed at the made-up machine"

update() { bash "$work/updater" >"$work/said" 2>&1; }
told() { jq -r '[.result, .why] | join(" ")' "$state/state.json"; }
lock() { cat "$work/machine/flake.lock"; }
next() { readlink -f "$TLONIX_PROFILE"; }
systems() { find "$work/profiles" -name 'system-*-link' | wc -l; }

# ── the machine as it is: system 1 runs, its folder is a git repository ─────
one=$(system 1)
nix-env -p "$TLONIX_PROFILE" --set "$one"
ln -s "$one" "$work/current"
ln -s "$one" "$work/booted"
echo '{ }' >"$work/machine/flake.nix"
echo "inputs 1" >"$work/machine/flake.lock"
git -C "$work/machine" init -q
git -C "$work/machine" config user.name machine
git -C "$work/machine" config user.email machine@localhost
git -C "$work/machine" add -A
git -C "$work/machine" commit -qm "the machine"

# ── no description ──────────────────────────────────────────────────────────
mv "$work/machine/flake.nix" "$work/away.nix"
update
is "a folder without a flake is said, and is no failed service" "$? $(told)" "0 failed flake"
mv "$work/away.nix" "$work/machine/flake.nix"
rm "$state/state.json"

# ── waiting ─────────────────────────────────────────────────────────────────
echo "inputs 2" >"$work/newest"
touch "$work/on-battery"
update
is "on battery it waits" "$? $(told)" "0 waiting battery"
is "and builds nothing" "$(grep -c build "$work/log" 2>/dev/null || true)" ""
since=$(jq -r .since "$state/state.json")
rm "$work/on-battery"
echo 1 >"$work/metered"
sleep 1
update
is "on a phone's connection it waits" "$? $(told)" "0 waiting metered"
is "since the first time it had to" "$(jq -r .since "$state/state.json")" "$since"
is "and Virgil can read since when" "$(jq -r .why "$state/held.json")" "metered"
rm "$work/metered"
touch "$work/no-answer"
echo 20 >"$work/network"
update
is "without a network it waits, and is no failed service" "$? $(told)" "0 waiting network"
rm "$work/network"
update
is "when nobody answers, that is what it says" "$? $(told)" "1 failed look"
rm "$work/no-answer"

# ── a build that fails ──────────────────────────────────────────────────────
touch "$work/broken"
update
is "a build that fails" "$? $(told)" "1 failed build"
is "leaves the folder describing what was built" "$(lock)" "inputs 1"
is "with nothing to commit" "$(git -C "$work/machine" status --porcelain)" ""
is "and the next start as it was" "$(next)" "$one"
echo "inputs of my own" >"$work/meanwhile"
rm "$state/failed"
update
is "inputs somebody changed meanwhile are left alone" "$(lock)" "inputs of my own"
rm "$work/broken" "$work/meanwhile"
git -C "$work/machine" checkout -q flake.lock
rm "$state/failed"
touch "$work/broken"
update
rm "$work/broken"
two=$(system 2)
echo "$two" >"$work/builds"
update
is "the same is not built again an hour later, and is still said" "$? $(told)" "0 failed build"
is "and the folder is still what was built" "$(lock)" "inputs 1"
TLONIX_UPDATE_ASKED=1 update
is "asked for, it is tried again" "$? $(told)" "0 ok "
is "the new version is the next start's" "$(next)" "$two"
is "and in the start menu, not switched to" "$(cat "$work/switched")" "system 2 boot"
is "now the new inputs are written down" "$(lock)" "inputs 2"
is "and committed" "$(git -C "$work/machine" log -1 --format=%s)" "chore(flake): update inputs (Tlonix updates)"
is "what waits is told" "$(jq -r '.system + " " + .changes[0]' "$state/pending.json")" "$two firefox: 147.0 → 147.0.1"
is "since is forgotten when all is well" "$(jq -r .since "$state/state.json")" null
update
is "nothing new" "$? $(told) $(tail -1 "$work/said")" "0 ok  Nothing changed since the last build (built)"

# ── a start menu with no room ───────────────────────────────────────────────
echo "inputs 3" >"$work/newest"
three=$(system 3)
echo "$three" >"$work/builds"
touch "$work/boot-is-full"
update
is "a full /boot is said" "$? $(told)" "1 failed install"
is "and the next start is the one that is in the menu" "$(next)" "$two"
before=$(systems)
update
is "an hour later it is tried again, and leaves no heap of versions" "$? $(systems)" "1 $before"
rm "$work/boot-is-full"
update
is "with room it goes through" "$? $(told) $(next)" "0 ok  $three"
is "the version that waited and never ran makes room" "$(systems)" 2
is "the one that runs is still there to go back to" "$(find "$work/profiles" -name 'system-*-link' -exec readlink {} \; | grep -cxF "$one")" 1

# ── switched off in the middle ──────────────────────────────────────────────
echo "inputs 4" >"$work/newest"
touch "$work/slow"
setsid bash "$work/updater" >"$work/said" 2>&1 &
pid=$!
for _ in $(seq 100); do grep -q 'inputs 4' "$work/machine/flake.lock" && [ "$(tail -1 "$work/log" | cut -c1-9)" = "nix build" ] && break; sleep 0.1; done
kill -TERM -- "-$pid"
wait "$pid"
rm "$work/slow"
is "stopped in the middle: the folder is what was built" "$(lock)" "inputs 3"
is "nothing is called a failure" "$(told)" "ok "
[ ! -e "$state/failed" ] && pass "and it is built the next time" || fail "a stopped build counts as a broken one"

# ── a version that does not start ───────────────────────────────────────────
mkdir -p "$work/entries"
echo "options init=$one/init quiet" >"$work/entries/nixos-aaa.conf"
echo "options init=$three/init quiet" >"$work/entries/nixos-bbb+1-2.conf"
echo "$three" >"$work/builds"
echo "inputs 3" >"$work/newest"
tlonix-fell-back "$work/entries"
is "with a try left nothing is given up" "$(told) $(next)" "ok  $three"
mv "$work/entries/nixos-bbb+1-2.conf" "$work/entries/nixos-bbb+0-3.conf"
tlonix-fell-back "$work/entries" >/dev/null
is "after three starts it is" "$(told)" "failed boot"
is "the one that runs is the machine's again" "$(next)" "$one"
[ ! -e "$state/pending.json" ] && pass "and nobody is told that an update is ready" || fail "pending.json is still there"
nix-env -p "$TLONIX_PROFILE" --set "$three"
echo '{"result":"ok"}' >"$state/state.json"
tlonix-fell-back "$work/entries" >/dev/null
is "also when it was in use before (Use it now), and nothing waited" "$(told) $(next)" "failed boot $one"
update
is "it is not tried again, and stays said" "$? $(told) $(next)" "0 failed boot $one"
echo "inputs 5" >"$work/newest"
five=$(system 5)
echo "$five" >"$work/builds"
update
is "something newer is" "$? $(told) $(next)" "0 ok  $five"

# ── which of the earlier systems stay ───────────────────────────────────────
rm -rf "$work/profiles" "$work/switched"
mkdir "$work/profiles"
now=$(date +%s)
age() { touch -h -d "@$((now - $2 * 86400))" "$TLONIX_PROFILE-$1-link"; }
for i in 1 2 3 4 5 6 7 8; do nix-env -p "$TLONIX_PROFILE" --set "$(system "$i")"; done
age 1 90; age 2 80; age 3 70; age 4 60; age 5 50; age 6 40; age 7 30; age 8 20
ln -sfn "$(system 2)" "$work/current"
ln -sfn "$(system 3)" "$work/booted"
left() { find "$work/profiles" -name 'system-*-link' | sed 's/.*system-\(.*\)-link/\1/' | sort -n | tr '\n' ' '; }
tlonix-tidy >"$work/said" 2>&1 || cat "$work/said"
is "the one that runs, the one it started with, and the newest three stay" "$(left)" "2 3 6 7 8 "
is "the start menu is written again" "$(cat "$work/switched")" "system 8 boot"
touch "$work/boot-is-full"
for i in 9 10 11; do nix-env -p "$TLONIX_PROFILE" --set "$(system "$i")"; done
age 9 19; age 10 18; age 11 17
rm "$work/switched"
tlonix-tidy >"$work/said" 2>&1
is "a start menu that cannot be written stops the sweep" "$?" 1
tlonix-tidy >"$work/said" 2>&1
is "the next week too, though nothing more goes" "$?" 1
rm "$work/boot-is-full"
tlonix-tidy >"$work/said" 2>&1
is "until it was written" "$? $(tail -1 "$work/switched")" "0 system 11 boot"
rm -rf "$work/profiles" "$work/switched"
mkdir "$work/profiles"
for i in 1 2 3 4 5 6 7 8; do nix-env -p "$TLONIX_PROFILE" --set "$(system "$i")"; done
nix-env -p "$TLONIX_PROFILE" --delete-generations 1 4 5
age 2 80; age 3 70; age 6 3; age 7 2; age 8 1
for i in 9 10 11; do nix-env -p "$TLONIX_PROFILE" --set "$(system "$i")"; done
tlonix-tidy >"$work/said" 2>&1 || cat "$work/said"
is "everything younger than two weeks stays" "$(left)" "2 3 6 7 8 9 10 11 "
[ ! -e "$work/switched" ] && pass "and with nothing to take, nothing is touched" || fail "the start menu was written for nothing"

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
