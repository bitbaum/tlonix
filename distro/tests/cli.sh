# The `tlonix` command, run against a made-up machine: a system profile with
# generations, an os-release, a flake folder, and stand-ins for nixos-rebuild,
# nix, sudo, tlonix-sky and tlonix-guide that only write down what they were
# asked to do. Nothing here changes a system.
#
#   cli=<the tlonix package> conf=<its /etc/tlonix/cli.conf> bash distro/tests/cli.sh
set -uo pipefail
tlonix="$cli/bin/tlonix"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0

pass() { echo "ok    $*"; }
fail() {
  echo "FAIL  $*"
  failures=$((failures + 1))
}
# expect <description> <expected exit> <expected text> -- <command...>
expect() {
  local desc=$1 code=$2 text=$3 out got
  shift 4
  out=$("$@" </dev/null 2>&1)
  got=$?
  if [ "$got" = "$code" ] && grep -qF -- "$text" <<<"$out"; then
    pass "$desc"
  else
    fail "$desc (exit $got, wanted $code)"
    sed 's/^/      | /' <<<"$out"
  fi
}

# ── the made-up machine ─────────────────────────────────────────────────────
mkdir -p "$work/profiles" "$work/store/aaa-nixos-system" "$work/store/bbb-nixos-system" "$work/flake" "$work/bin" "$work/home"
ln -s ../store/aaa-nixos-system "$work/profiles/system-6-link"
ln -s ../store/bbb-nixos-system "$work/profiles/system-7-link"
ln -s system-7-link "$work/profiles/system"
ln -s "$work/store/bbb-nixos-system" "$work/current"
ln -s "$work/store/bbb-nixos-system" "$work/booted"
echo "26.11.20261201.abcdef" >"$work/store/bbb-nixos-system/nixos-version"
printf 'NAME=Tlonix\nPRETTY_NAME="Tlonix 26.11 (Zokor)"\nVARIANT_ID=tlonix\n' >"$work/os-release"
printf 'flake=%s\nconfiguration=tlonix\n' "$work/flake" >"$work/cli.conf"
cat >"$work/flake/flake.nix" <<'FLAKE'
{
  outputs = { nixpkgs, ... }: {
    nixosConfigurations.tlonix = nixpkgs.lib.nixosSystem { };
  };
}
FLAKE
cat >"$work/flake/flake.lock" <<'LOCK'
{
  "nodes": {
    "nixpkgs": { "locked": { "rev": "1111111111111111111111111111111111111111", "lastModified": 1797465600 } },
    "tlonix": { "locked": { "rev": "2222222222222222222222222222222222222222", "lastModified": 1797465600 } },
    "root": { "inputs": { "nixpkgs": "nixpkgs", "tlonix": "tlonix" } }
  },
  "root": "root",
  "version": 7
}
LOCK

# Stand-ins: each writes its arguments to $work/log and does nothing else.
for tool in nixos-rebuild sudo nix; do
  cat >"$work/bin/$tool" <<STUB
#!/bin/sh
echo "$tool \$*" >>"$work/log"
if [ "$tool" = sudo ]; then exec "\$@"; fi
if [ "$tool" = nixos-rebuild ] && [ "\$1" = list-generations ]; then
  printf '   6   2026-12-20 10:00:00   \n   7   2026-12-22 10:00:00   (current)\n'
fi
exit 0
STUB
  chmod +x "$work/bin/$tool"
done
cat >"$work/bin/tlonix-sky" <<'STUB'
#!/bin/sh
echo "tlonix-sky $*" >>"$WORK/log"
case "${1:-}" in
  "") echo "screen 0: World lake, look auto" ;;
  --help) echo "  tlonix-sky world <a World>         babel lake village" ;;
  world)
    case " next today none babel lake village " in
      *" $2 "*) echo "screen 0: World $2, look auto" ;;
      *) echo "tlonix-sky: \"$2\" is not a World. There are: babel lake village (and next, today, none)" >&2; exit 2 ;;
    esac
    ;;
esac
STUB
chmod +x "$work/bin/tlonix-sky"
# A wallpaper with its registry, as the sky package installs it beside tlonix-sky.
mkdir -p "$work/share/plasma/wallpapers/com.tlonix.sky/contents/ui"
{
  echo ".pragma library"
  echo "var REGISTRY = "
  echo '{ "spec": 1, "worlds": [ { "id": "babel" }, { "id": "lake" }, { "id": "village" } ] };'
} >"$work/share/plasma/wallpapers/com.tlonix.sky/contents/ui/registry.js"
cat >"$work/bin/tlonix-guide" <<'STUB'
#!/bin/sh
echo "tlonix-guide $*" >>"$WORK/log"
STUB
chmod +x "$work/bin/tlonix-guide"

# systemd: a unit is there when $work/units has a file of its name; starting
# one runs that file; `failed` and `failed-user` hold what is listed as failed.
mkdir -p "$work/units"
cat >"$work/bin/systemctl" <<'STUB'
#!/bin/sh
echo "systemctl $*" >>"$WORK/log"
case "$*" in
  "cat "*) test -e "$WORK/units/$2" ;;
  "start "*) sh "$WORK/units/$2" ;;
  "is-enabled -q "*) exit 0 ;;
  "--user --failed "*) cat "$WORK/failed-user" 2>/dev/null; exit 0 ;;
  "--failed "*) cat "$WORK/failed" 2>/dev/null; exit 0 ;;
  "show -p ActiveState "*) echo inactive ;;
  *) exit 1 ;;
esac
STUB
cat >"$work/bin/busctl" <<'STUB'
#!/bin/sh
for a in "$@"; do printf '%s|' "$a" >>"$WORK/notices"; done
echo >>"$WORK/notices"
STUB
printf '#!/bin/sh\nexit 0\n' >"$work/bin/journalctl"
chmod +x "$work/bin/systemctl" "$work/bin/busctl" "$work/bin/journalctl"

export WORK=$work HOME="$work/home" XDG_STATE_HOME="$work/home/state"
export PATH="$work/bin:$PATH"
export TLONIX_PROFILE="$work/profiles/system" TLONIX_CURRENT_SYSTEM="$work/current" TLONIX_BOOTED_SYSTEM="$work/booted"
export TLONIX_OS_RELEASE="$work/os-release" TLONIX_CLI_CONF="$work/cli.conf" TLONIX_PENDING="$work/pending.json"
export TLONIX_UPDATE_STATE="$work/state.json" TLONIX_MISSING_APPS="$work/apps-missing.json" TLONIX_PCI="$work/pci" TLONIX_BOOT="$work/no-boot"
unset TLONIX_FLAKE_DIR TLONIX_CONFIGURATION || true

# ── help on every level ─────────────────────────────────────────────────────
expect "tlonix --help" 0 "Usage: tlonix <command>" -- "$tlonix" --help
expect "tlonix (no command) shows help" 0 "Commands:" -- "$tlonix"
expect "tlonix help" 0 "Commands:" -- "$tlonix" help
expect "tlonix status --help" 0 "Usage: tlonix status" -- "$tlonix" status --help
expect "tlonix update --help" 0 "Usage: tlonix update [--yes]" -- "$tlonix" update --help
expect "tlonix update --help names the flake from cli.conf" 0 "nixos-rebuild switch --flake $work/flake#tlonix" -- "$tlonix" update --help
expect "tlonix rollback --help" 0 "Usage: tlonix rollback [--yes]" -- "$tlonix" rollback --help
expect "tlonix generations --help" 0 "Usage: tlonix generations" -- "$tlonix" generations --help
expect "tlonix world --help" 0 "tlonix world set <World>" -- "$tlonix" world --help
expect "tlonix world list --help" 0 "Usage: tlonix world list" -- "$tlonix" world list --help
expect "tlonix world set --help" 0 "Usage: tlonix world set <World>" -- "$tlonix" world set --help
expect "tlonix virgil --help" 0 "Usage: tlonix virgil" -- "$tlonix" virgil --help
expect "tlonix doctor --help" 0 "Usage: tlonix doctor" -- "$tlonix" doctor --help
expect "tlonix help rollback" 0 "Usage: tlonix rollback" -- "$tlonix" help rollback
expect "tlonix --version" 0 "tlonix 0.2.0-preview" -- "$tlonix" --version
expect "an unknown command fails" 2 "unknown command 'frobnicate'" -- "$tlonix" frobnicate
expect "an unknown world subcommand fails" 2 "unknown 'paint'" -- "$tlonix" world paint

# ── status and generations ──────────────────────────────────────────────────
expect "status: Tlonix" 0 "System:       Tlonix 26.11 (Zokor)" -- "$tlonix" status
expect "status: the generation" 0 "Generation:   7" -- "$tlonix" status
expect "status: the NixOS version" 0 "NixOS:        26.11.20261201.abcdef" -- "$tlonix" status
expect "status: the flake" 0 "Flake:        $work/flake#tlonix" -- "$tlonix" status
expect "status: nixpkgs pinned" 0 "nixpkgs: 1111111111111111111111111111111111111111" -- "$tlonix" status
expect "status: tlonix pinned" 0 "tlonix: 2222222222222222222222222222222222222222" -- "$tlonix" status
expect "status: the World shown" 0 "Desktop:      screen 0: World lake, look auto" -- "$tlonix" status
ln -s "$work/store/aaa-nixos-system" "$work/profiles/system-8-link"
ln -sfn system-8-link "$work/profiles/system"
expect "status: a system waiting for the next start" 0 "Next start:" -- "$tlonix" status
ln -sfn system-7-link "$work/profiles/system"

# ── the updates, as distro/modules/updates.nix writes them down ─────────────
line() { # <description> <the whole line> <command...>
  local desc=$1 want=$2 out
  shift 2
  out=$("$@" </dev/null 2>&1)
  if grep -qxF -- "$want" <<<"$out"; then pass "$desc"; else fail "$desc: wanted '$want'"; sed 's/^/      | /' <<<"$out"; fi
}
no_line() { # <description> <what no line has> <command...>
  local desc=$1 text=$2 out
  shift 2
  out=$("$@" </dev/null 2>&1)
  if grep -qF -- "$text" <<<"$out"; then fail "$desc"; sed 's/^/      | /' <<<"$out"; else pass "$desc"; fi
}
waits() { # <system> : pending.json
  printf '{"system":"%s","built":"2026-12-22T14:02:00+00:00","changes":["firefox: 147.0 → 147.0.1","kitty: 0.45.0 → 0.45.1"]}\n' "$1" >"$work/pending.json"
}
state() { # <result> <why> <days between the first trouble and the last try> <good>
  jq -n --arg r "$1" --arg w "$2" --arg s "$(date -Is -d "$3 days ago")" --arg g "$4" \
    --arg t "$([ "$1" = ok ] && echo 2026-12-23T09:30:00+00:00 || date -Is)" \
    '{tried: $t, result: $r, why: $w, since: (if $r == "ok" then null else $s end), good: $g}' >"$work/state.json"
}
export TZ=UTC
touch "$work/units/tlonix-update.timer"
no_line "status: no word of updates before there was a look" "Updates:" "$tlonix" status
line "doctor: no look yet" "  ok    automatic updates are on; they have not looked yet" "$tlonix" doctor
waits "$work/store/aaa-nixos-system"
state ok "" 0 2026-12-23T09:30:00+00:00
line "status: the update that is ready" "Update ready: built 2026-12-22 14:02, 2 programs changed (use it now: systemctl start tlonix-update-apply)" "$tlonix" status
line "status: up to date" "Updates:      up to date, last looked 2026-12-23 09:30" "$tlonix" status
line "doctor: up to date" "  ok    automatic updates: up to date, last looked 2026-12-23 09:30" "$tlonix" doctor
waits "$work/store/bbb-nixos-system"
no_line "status: nothing is ready when that version already runs" "Update ready" "$tlonix" status
rm "$work/pending.json"
state failed build 2 2026-12-20T08:00:00+00:00
since=$(date -d "$(jq -r .since "$work/state.json")" '+%Y-%m-%d %H:%M')
line "status: a build that fails says so" "Updates:      not going on since $since: the new version could not be built (last good: 2026-12-20 08:00)" "$tlonix" status
expect "doctor: a build that fails is a warning, not a FAIL" 0 "warn  automatic updates: not going on since $since: the new version could not be built" -- "$tlonix" doctor
state waiting battery 1 ""
expect "doctor: waiting for the charger is no trouble on the first days" 0 "ok    automatic updates: waiting since" -- "$tlonix" doctor
state waiting battery 8 ""
expect "doctor: after a week it is" 0 "warn  automatic updates: waiting since" -- "$tlonix" doctor
for why in battery metered network look space build install boot; do
  state failed "$why" 1 ""
  no_line "every reason has words: $why" "not known" "$tlonix" status
done

# The notice: once for each trouble, and not at every first stumble.
notices() { if [ -e "$work/notices" ]; then wc -l <"$work/notices"; else echo 0; fi; }
told() { # <description> <how many notices there are after two tries> [args]
  local desc=$1 want=$2
  shift 2
  "$tlonix" _notice "$@" && "$tlonix" _notice "$@"
  if [ "$(notices)" = "$want" ]; then pass "$desc"; else fail "$desc: $(notices) notices, wanted $want"; cat "$work/notices" 2>/dev/null; fi
}
state ok "" 0 ""
told "notice: none when all is well" 0
state failed build 0 ""
told "notice: none on the first day of a trouble" 0
state failed build 2 ""
told "notice: said once when it lasts" 1
if grep -q "|Updates are not going on|For 2 days now: the new version could not be built" "$work/notices"; then pass "notice: with the reason"; else fail "notice: $(cat "$work/notices")"; fi
state failed look 0 ""
jq --arg s "$(date -Is -d "9 days ago")" '.since = $s | .tried = $s' "$work/state.json" >"$work/s" && mv "$work/s" "$work/state.json"
told "notice: a computer that was off for a week had no trouble for a week" 1
state failed build 3 ""
touch "$work/a-file"
XDG_STATE_HOME="$work/a-file" told "notice: not said every hour where it cannot be written down" 1
state waiting battery 1 ""
told "notice: a day on battery is nothing to say" 1
state waiting battery 4 ""
told "notice: after three days it is" 2
if grep -q "|No updates for 4 days|They wait until the computer is plugged in. To get them now: tlonix update|" "$work/notices"; then pass "notice: what waits, and what to type"; else fail "notice: $(cat "$work/notices")"; fi
state waiting metered 5 ""
told "notice: a phone's connection is said by Virgil where he is" 2 --virgil
told "notice: and by this where he is not" 3
state failed boot 0 ""
told "notice: a version that went back is said at once" 4 --virgil
echo '["old-app"]' >"$work/apps-missing.json"
state ok "" 0 ""
told "notice: an app left out is said once" 5
expect "doctor: an app left out" 0 "warn  left out, because NixOS has no app of that name any more: old-app" -- "$tlonix" doctor
rm -f "$work/state.json" "$work/apps-missing.json"

expect "generations" 0 "(current)" -- "$tlonix" generations

# The same for programs: one JSON object, and what a person reads is in it.
json() { # json <description> <test, of the answer d> <command...>
  local desc=$1 test=$2 out
  shift 2
  out=$("$@" </dev/null 2>/dev/null)
  if holds "$test" <<<"$out"; then pass "$desc"; else
    fail "$desc"
    sed 's/^/      | /' <<<"$out"
  fi
}
holds() { python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(not eval(sys.argv[1]))' "$1"; }
json "status --json" "d['tlonix'] is True and d['nixos'] == '26.11.20261201.abcdef' and d['flake']['folder'] == '$work/flake'" "$tlonix" status --json
json "generations --json" "isinstance(d, dict)" "$tlonix" generations --json
json "world list --json" "'babel' in json.dumps(d)" "$tlonix" world list --json
json "doctor --json" "d['failed'] == 0" "$tlonix" doctor --json
for command in ask explain agents mcp settings programs keys playing; do
  expect "$command --help" 0 "Usage: tlonix $command" -- "$tlonix" $command --help
done
expect "settings, when Virgil is not running, says how to start him" 4 "tlonix-guide" -- env XDG_RUNTIME_DIR="$work/none" "$tlonix" settings
rm -f "$work/log"
expect "virgil listen" 0 "" -- "$tlonix" virgil listen
if grep -qx "tlonix-guide listen" "$work/log" 2>/dev/null; then pass "virgil listen runs tlonix-guide listen"; else fail "virgil listen ran: $(cat "$work/log" 2>/dev/null)"; fi

# ── update and rollback ask first ───────────────────────────────────────────
rm -f "$work/log"
expect "update without a terminal and without --yes refuses" 1 "Pass --yes" -- "$tlonix" update
expect "update prints what it will run" 1 "nix flake update --flake $work/flake" -- "$tlonix" update
sed -i '/^systemctl cat /d' "$work/log" && [ -s "$work/log" ] || rm -f "$work/log"
if [ ! -e "$work/log" ]; then pass "update refused: nothing ran"; else fail "update refused, but something ran: $(cat "$work/log")"; fi
expect "update --yes runs" 0 "This will run:" -- "$tlonix" update --yes
if grep -qx "nix flake update --flake $work/flake" "$work/log" && grep -qx "nixos-rebuild switch --flake $work/flake#tlonix" "$work/log"; then
  pass "update --yes: nix flake update, then nixos-rebuild switch"
else
  fail "update --yes ran: $(cat "$work/log" 2>/dev/null)"
fi
rm -f "$work/log"
expect "rollback without a terminal and without --yes refuses" 1 "Pass --yes" -- "$tlonix" rollback
if [ ! -e "$work/log" ]; then pass "rollback refused: nothing ran"; else fail "rollback refused, but something ran"; fi
expect "rollback --yes runs" 0 "nixos-rebuild switch --rollback --no-reexec" -- "$tlonix" rollback --yes
if grep -qx "nixos-rebuild switch --rollback --no-reexec" "$work/log"; then pass "rollback --yes: nixos-rebuild switch --rollback --no-reexec"; else fail "rollback --yes ran: $(cat "$work/log" 2>/dev/null)"; fi
# On a terminal, answering n changes nothing, answering y runs.
if command -v script >/dev/null 2>&1; then
  rm -f "$work/log"
  echo n | script -qec "$tlonix rollback" /dev/null >/dev/null 2>&1
  if [ ! -e "$work/log" ]; then pass "rollback, answered n: nothing ran"; else fail "rollback, answered n, ran something"; fi
  echo y | script -qec "$tlonix rollback" /dev/null >/dev/null 2>&1
  if grep -qx "nixos-rebuild switch --rollback --no-reexec" "$work/log" 2>/dev/null; then pass "rollback, answered y: runs"; else fail "rollback, answered y, did not run"; fi
fi
TLONIX_FLAKE_DIR="$work/nowhere" expect "update without a flake says so" 1 "no flake.nix in $work/nowhere" -- env TLONIX_FLAKE_DIR="$work/nowhere" "$tlonix" update --yes

# Where the machine keeps itself current, its updater is asked: one way to update.
touch "$work/units/tlonix-update-now.service" "$work/units/tlonix-update-apply.service"
expect "update: refuses without --yes there too" 1 "Pass --yes" -- "$tlonix" update
rm -f "$work/log"
echo '{"result":"ok"}' >"$work/only-ok.json"
expect "update: nothing new" 0 "Updates: up to date" -- env TLONIX_UPDATE_STATE="$work/only-ok.json" "$tlonix" update --yes
state ok "" 0 ""
printf 'cp %s %s\n' "$work/ready.json" "$work/pending.json" >"$work/units/tlonix-update-now.service"
waits "$work/store/aaa-nixos-system" && mv "$work/pending.json" "$work/ready.json"
expect "update: something new is built and used" 0 "  firefox: 147.0 → 147.0.1" -- "$tlonix" update --yes
if grep -qx "systemctl start tlonix-update-apply.service" "$work/log" && ! grep -q "^nixos-rebuild\|^nix " "$work/log"; then
  pass "update --yes: the updater's own two services, nothing beside them"
else
  fail "update --yes ran: $(cat "$work/log")"
fi
rm -f "$work/pending.json"
state failed build 0 ""
echo "exit 1" >"$work/units/tlonix-update-now.service"
expect "update: a start that was refused does not give an old reason" 1 "it did not go through. Nothing changed." -- "$tlonix" update --yes
state failed space 0 ""
mv "$work/state.json" "$work/after.json"
echo "cp $work/after.json $work/state.json; exit 1" >"$work/units/tlonix-update-now.service"
expect "update: what went wrong, in words" 1 "it did not go through: the disk is almost full. Nothing changed." -- "$tlonix" update --yes
if command -v script >/dev/null 2>&1; then
  # A "no" to using it now, and Ctrl+C while it is watched.
  echo "cp $work/ready.json $work/pending.json" >"$work/units/tlonix-update-now.service"
  out=$(printf 'y\nn\n' | script -qec "$tlonix update" /dev/null 2>&1)
  if grep -q "The next start uses it\." <<<"$out" && ! grep -q "Nothing was changed" <<<"$out"; then pass "update: a no at the end says what comes"; else fail "update: a no at the end said: $out"; fi
  rm -f "$work/pending.json"
  printf '#!/bin/sh\necho $$ >"$WORK/watcher"\nexec sleep 60\n' >"$work/bin/journalctl"
  echo "sleep 60" >"$work/units/tlonix-update-now.service"
  out=$({ sleep 3; printf '\003'; sleep 1; } | script -qec "$tlonix update --yes" /dev/null 2>&1)
  if grep -q "It goes on in the background" <<<"$out" && ! kill -0 "$(cat "$work/watcher")" 2>/dev/null; then pass "update: Ctrl+C ends the watching, and says so"; else fail "update: Ctrl+C: $out"; fi
  printf '#!/bin/sh\nexit 0\n' >"$work/bin/journalctl"
fi
rm -f "$work/state.json" "$work/units/tlonix-update-now.service"

# ── worlds and Virgil ───────────────────────────────────────────────────────
expect "world list: the Worlds" 0 "Worlds: babel lake village" -- "$tlonix" world list
expect "world list: the one shown" 0 "Now:    screen 0: World lake, look auto" -- "$tlonix" world list
# The list comes from the registry even when tlonix-sky's help says nothing about it.
sed -i 's/--help) echo "  tlonix-sky world <a World>         babel lake village"/--help) echo "  tlonix-sky world <a World>"/' "$work/bin/tlonix-sky"
expect "world list: from the registry, not the help line" 0 "Worlds: babel lake village" -- "$tlonix" world list
mv "$work/share" "$work/share-away"
printf 'worlds="babel lake village"\n' >>"$work/bin/tlonix-sky"
expect "world list: from the list in tlonix-sky when there is no registry" 0 "Worlds: babel lake village" -- "$tlonix" world list
sed -i 's/^worlds=.*//' "$work/bin/tlonix-sky"
expect "world list: nothing names the Worlds" 0 "Worlds: unknown" -- "$tlonix" world list
mv "$work/share-away" "$work/share"
expect "world: the same as world list" 0 "Worlds: babel lake village" -- "$tlonix" world
rm -f "$work/log"
expect "world set babel" 0 "World babel" -- "$tlonix" world set babel
if grep -qx "tlonix-sky world babel" "$work/log"; then pass "world set babel runs tlonix-sky world babel"; else fail "world set ran: $(cat "$work/log" 2>/dev/null)"; fi
expect "world set of a World that is not one is refused" 2 "is not a World" -- "$tlonix" world set nowhere
expect "world set without a name" 1 "usage: tlonix world set" -- "$tlonix" world set
rm -f "$work/log"
expect "virgil" 0 "" -- "$tlonix" virgil
if grep -qx "tlonix-guide open" "$work/log" 2>/dev/null; then pass "virgil runs tlonix-guide open"; else fail "virgil ran: $(cat "$work/log" 2>/dev/null)"; fi

rm -f "$work/log"
expect "virgil with words" 0 "" -- "$tlonix" virgil install ripgrep
if grep -qx "tlonix-guide ask install ripgrep" "$work/log" 2>/dev/null; then pass "virgil passes the words on"; else fail "virgil ran: $(cat "$work/log" 2>/dev/null)"; fi

# code: the person's coding helper, in the folder they are in.
expect "code --help" 0 "Usage: tlonix code" -- "$tlonix" code --help
expect "code: none installed says how to get one" 1 "no coding helper is installed" -- "$tlonix" code
expect "code --list: none here" 0 "  -      claude" -- "$tlonix" code --list
for h in codex claude; do
  printf '#!/bin/sh\necho "%s in $PWD: $*" >>"%s/log"\n' "$h" "$work" >"$work/bin/$h"
  chmod +x "$work/bin/$h"
done
rm -f "$work/log"
(cd "$work/flake" && "$tlonix" code </dev/null >/dev/null 2>&1)
if grep -qx "claude in $work/flake: " "$work/log"; then pass "code starts the first helper that is here, in this folder"; else fail "code ran: $(cat "$work/log" 2>/dev/null)"; fi
rm -f "$work/log"
"$tlonix" code codex -- --resume </dev/null >/dev/null 2>&1
if grep -q "^codex in .*: --resume$" "$work/log"; then pass "code <helper> -- passes the rest on"; else fail "code codex ran: $(cat "$work/log" 2>/dev/null)"; fi
rm -f "$work/log"
TLONIX_CODE=codex "$tlonix" code </dev/null >/dev/null 2>&1
if grep -q "^codex in " "$work/log"; then pass "code: TLONIX_CODE names the helper"; else fail "TLONIX_CODE ran: $(cat "$work/log" 2>/dev/null)"; fi
expect "code --list: what is here" 0 "  here   claude" -- "$tlonix" code --list
expect "code: a helper that is not installed" 1 "'aider' is not installed" -- "$tlonix" code aider
rm -f "$work/bin/codex" "$work/bin/claude"

# shell: plain or comfort is the person's own mark.
expect "shell --help" 0 "Usage: tlonix shell" -- "$tlonix" shell --help
expect "shell: comfort until told" 0 "comfort" -- "$tlonix" shell
expect "shell plain" 0 "plain from now on" -- "$tlonix" shell plain
if [ -e "$HOME/.config/tlonix/plain-shell" ]; then pass "shell plain leaves its mark"; else fail "no mark in $HOME/.config/tlonix"; fi
expect "shell status: plain" 0 "plain" -- "$tlonix" shell status
expect "shell comfort" 0 "comfort again" -- "$tlonix" shell comfort
if [ ! -e "$HOME/.config/tlonix/plain-shell" ]; then pass "shell comfort takes the mark away"; else fail "the mark is still there"; fi
expect "shell: anything else is refused" 1 "plain, comfort, status or colours" -- "$tlonix" shell loud

# shell colours: the person's choice goes to tlonix-colours (tests/colours.sh tries that).
expect "shell colours without the look" 1 "tlonix-colours is not here" -- "$tlonix" shell colours
printf '#!/bin/sh\necho "$*" >>"%s/colours-asked"\n[ $# -gt 1 ] || echo dark\n' "$work" >"$work/bin/tlonix-colours"
chmod +x "$work/bin/tlonix-colours"
expect "shell colours: which it is" 0 "dark" -- "$tlonix" shell colours
expect "shell colours desktop" 0 "light and dark with the desktop" -- "$tlonix" shell colours desktop
if grep -qx "terminal desktop" "$work/colours-asked"; then pass "the choice is passed on"; else fail "tlonix-colours was not asked"; fi
expect "shell colours: anything else is refused" 1 "desktop or dark" -- "$tlonix" shell colours pink
rm "$work/bin/tlonix-colours"

# ── doctor ──────────────────────────────────────────────────────────────────
expect "doctor: Tlonix" 0 "ok    this is Tlonix" -- "$tlonix" doctor
expect "doctor: the flake" 0 "ok    the machine's flake: $work/flake#tlonix" -- "$tlonix" doctor
expect "doctor: nix with flakes" 0 "flakes switched on" -- "$tlonix" doctor
echo "backup.service loaded failed failed Backup" >"$work/failed-user"
expect "doctor: a person's own failed service" 0 "of your own services these failed: backup.service" -- "$tlonix" doctor
rm "$work/failed-user"

# /boot is judged by how many more versions fit, not by a number of gigabytes.
truncate -s 1K "$work/store/bbb-nixos-system/kernel" "$work/store/bbb-nixos-system/initrd"
expect "doctor: /boot with room" 0 "ok    $work has room for many more versions" -- env TLONIX_BOOT="$work" "$tlonix" doctor
truncate -s 900T "$work/store/bbb-nixos-system/initrd" 2>/dev/null || truncate -s 8T "$work/store/bbb-nixos-system/initrd"
expect "doctor: /boot without" 0 "warn  $work has room for no new version" -- env TLONIX_BOOT="$work" "$tlonix" doctor
rm "$work/store/bbb-nixos-system/kernel" "$work/store/bbb-nixos-system/initrd"

# The graphics card: a made-up bus, the real list of names.
card() { # <address> <class> <vendor> <device> [driver]
  mkdir -p "$work/pci/$1" "$work/drivers/${5:-none}"
  echo "$2" >"$work/pci/$1/class"
  echo "$3" >"$work/pci/$1/vendor"
  echo "$4" >"$work/pci/$1/device"
  [ -z "${5:-}" ] || ln -s "$work/drivers/$5" "$work/pci/$1/driver"
}
card 00:02.0 0x030000 0x8086 0x9a49 i915
expect "doctor: an Intel chip" 0 "ok    graphics: Intel Iris Xe Graphics, with the free driver i915" -- "$tlonix" doctor
no_line "doctor: and no line to write for it" "tlonix.graphics" "$tlonix" doctor
card 01:00.0 0x030200 0x10de 0x28e0 nouveau
expect "doctor: two chips are said to be out of reach yet" 0 "hardware.nvidia.prime" -- "$tlonix" doctor
rm -r "$work/pci"
card 01:00.0 0x030000 0x10de 0x2504 nouveau
card 01:00.1 0x040300 0x10de 0x228e snd_hda_intel
expect "doctor: a newer NVIDIA card" 0 "ok    graphics: NVIDIA GeForce RTX 3060 Lite Hash Rate, with the free driver nouveau" -- "$tlonix" doctor
line "doctor: its line" '          tlonix.graphics.nvidia = "current";' "$tlonix" doctor
line "doctor: its licence" '          nixpkgs.config.allowUnfreePackages = [ "nvidia-x11" "nvidia-settings" ];' "$tlonix" doctor
rm -r "$work/pci"
card 01:00.0 0x030000 0x10de 0x1c03
expect "doctor: a card no driver took" 0 "warn  graphics: NVIDIA GeForce GTX 1060 6GB, and no driver took it" -- "$tlonix" doctor
line "doctor: the older driver for an older card" '          tlonix.graphics.nvidia = "older";' "$tlonix" doctor
line "doctor: and its licence" '          nixpkgs.config.allowUnfreePackages = [ "nvidia-x11" "nvidia-settings" "nvidia-kernel-modules" ];' "$tlonix" doctor
rm -r "$work/pci"
card 01:00.0 0x030000 0x10de 0x1004 nouveau
no_line "doctor: a card before those keeps the free driver" "tlonix.graphics" "$tlonix" doctor
rm -r "$work/pci"
card 01:00.0 0x030000 0x10de 0x2504 nvidia
no_line "doctor: nothing to write once the driver is there" "tlonix.graphics" "$tlonix" doctor
rm -r "$work/pci"

# And against every NVIDIA display device there is a name for: the driver goes by the family.
ids=$(sed -n 's/^export TLONIX_PCI_IDS=//p; s/^TLONIX_PCI_IDS=//p' "$tlonix" | head -1 | tr -d "\"'")
eval "$(sed -n '/^nvidia_kind() {/,/^}/p' "$tlonix")"
wrong=0 seen=0
while read -r id chip; do
  case "$chip" in
    GM* | GP* | GV*) want=older ;;
    TU* | GA* | AD* | GB*) want=current ;;
    GK* | GF* | GT* | G8* | G9* | NV*) want=none ;;
    *) continue ;;
  esac
  seen=$((seen + 1))
  [ "$(nvidia_kind "0x$id")" = "$want" ] || { wrong=$((wrong + 1)); echo "      | $id $chip: $(nvidia_kind "0x$id"), wanted $want"; }
done < <(awk '/^[0-9a-f]/ { m = ($1 == "10de") } m && /^\t[0-9a-f]/ && !/Audio|USB|UCSI|Tegra|NVSwitch|SATA|IDE|SMBus|Bridge|Ethernet|Memory|LPC|PCI|Co-?[Pp]rocessor/ { print $1, $2 }' "$ids")
if [ "$wrong" = 0 ] && [ "$seen" -gt 1000 ]; then pass "the right driver for each of $seen NVIDIA cards"; else fail "$wrong of $seen NVIDIA cards get the wrong driver"; fi

rm "$work/flake/flake.nix"
json "doctor --json: a FAIL is in it too" "d['failed'] > 0" "$tlonix" doctor --json
expect "doctor: no flake is a FAIL" 1 "FAIL  no flake.nix" -- "$tlonix" doctor

# The module's cli.conf is the one the command reads.
if grep -q '^flake=' "$conf" && grep -q '^configuration=' "$conf"; then pass "cli.conf names the flake and the configuration"; else fail "cli.conf: $(cat "$conf")"; fi

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
