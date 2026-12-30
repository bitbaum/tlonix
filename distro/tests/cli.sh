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
  "--user cat loki-agent.service") test -e "$WORK/units/loki-agent.service" ;;
  "--user is-active --quiet loki-agent.service") test -e "$WORK/loki-running" ;;
  "--user restart loki-agent.service") exit 0 ;;
  *) exit 1 ;;
esac
STUB
cat >"$work/bin/busctl" <<'STUB'
#!/bin/sh
case "$*" in *supportInformation*) cat "$WORK/kwin" 2>/dev/null; exit 0 ;; esac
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
export TLONIX_SYS="$work/sys" TLONIX_PROC="$work/proc"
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
expect "tlonix --version" 0 "tlonix 0.3.0-preview" -- "$tlonix" --version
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
for command in ask explain agents mcp settings programs keys playing ports colour web; do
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
# Loki's agent waits for the next login unless it is idle.
touch "$work/units/loki-agent.service" "$work/loki-running"
mkdir -p "$work/home/.loki"
printf '[{"tab":"work","dir":"/tmp","working":true}]\n' >"$work/home/.loki/open-tabs.json"
printf 'cp %s %s\n' "$work/ready.json" "$work/pending.json" >"$work/units/tlonix-update-now.service"
waits "$work/store/aaa-nixos-system" && mv "$work/pending.json" "$work/ready.json"
expect "update: a busy Loki agent is not restarted" 0 "Loki's agent is at work: it is not restarted" -- "$tlonix" update --yes
if grep -q -- "--user restart loki-agent.service" "$work/log"; then
  fail "update restarted a busy Loki agent"
else
  pass "update: a busy Loki agent is left until the next login"
fi
printf '[{"tab":"work","dir":"/tmp","working":false}]\n' >"$work/home/.loki/open-tabs.json"
printf 'cp %s %s\n' "$work/ready.json" "$work/pending.json" >"$work/units/tlonix-update-now.service"
waits "$work/store/aaa-nixos-system" && mv "$work/pending.json" "$work/ready.json"
expect "update: an idle Loki agent is restarted" 0 "Loki's agent was idle and is restarted" -- "$tlonix" update --yes
if grep -q -- "--user restart loki-agent.service" "$work/log"; then
  pass "update: the idle agent was asked to restart"
else
  fail "update did not restart an idle Loki agent: $(cat "$work/log")"
fi
rm -f "$work/units/loki-agent.service" "$work/loki-running" "$work/home/.loki/open-tabs.json"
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

# try: a program without installing it. (Here nix is a stand-in with four programs.)
mkdir -p "$work/try/bin" "$work/store/tool/bin" "$work/store/window/bin" "$work/store/window/share/applications"
printf '#!/bin/sh\necho "tool ran in $HOME: $*"\n' >"$work/store/tool/bin/thetool"
printf '#!/bin/sh\necho "the window opened"\n' >"$work/store/window/bin/blender"
touch "$work/store/window/share/applications/blender.desktop"
chmod +x "$work/store/tool/bin/thetool" "$work/store/window/bin/blender"
cat >"$work/try/bin/nix" <<NIX
#!/bin/sh
echo "nix \$*" >>"$work/tried"
case "\$*" in
  *"nixpkgs#tool.meta"*) echo '{"what":"A tool","main":"thetool","closed":false,"broken":false}' ;;
  *"nixpkgs#blender.meta"*) echo '{"what":"3D","main":"blender","closed":false,"broken":false}' ;;
  *"nixpkgs#kdePackages.kay.meta"*) echo '{"what":"Of KDE","main":"thetool","closed":false,"broken":false}' ;;
  *"nixpkgs#shut.meta"*) echo '{"what":"Closed","main":"thetool","closed":true,"broken":false}' ;;
  *"nixpkgs#both.meta"*) echo '{"what":"Closed and large","main":"thetool","closed":true,"broken":false}' ;;
  eval*) exit 1 ;;
  *--dry-run*both*) printf 'this derivation will be built:\n  x.drv\nthese 9 paths will be fetched (5.1 GiB download, 9 GiB unpacked):\n' ;;
  *--dry-run*blender*) echo 'these 3 paths will be fetched (488.3 MiB download, 1.9 GiB unpacked):' ;;
  *--dry-run*) echo 'these 1 paths will be fetched (14.3 KiB download, 51.2 KiB unpacked):' ;;
  *--print-out-paths*blender) echo "$work/store/window" ;;
  *--print-out-paths*) echo "$work/store/tool" ;;
esac
NIX
chmod +x "$work/try/bin/nix"
try() { env PATH="$work/try/bin:$PATH" "$tlonix" try "$@"; }
expect "try --help" 0 "Usage: tlonix try" -- "$tlonix" try --help
expect "try: runs it with the arguments" 0 "tool ran in $HOME: --one two" -- try tool -- --one two
expect "try: says how to keep it" 0 "tlonix virgil install tool" -- try tool -- x
expect "try: a program of KDE, by its plain name" 0 "tlonix virgil install kdePackages.kay" -- try kay -- x
expect "try: an unknown program" 1 "no program called 'nothere'" -- try nothere
expect "try: a name that is more than a name is refused" 1 "not the name of a program" -- try 'a; b'
expect "try: a large one asks first" 1 "488.3 MiB. Pass --yes" -- try Blender
expect "try: by the name people know, after a yes" 0 "the window opened" -- try Blender --yes
expect "try: a closed one asks first" 1 "that is a closed program" -- try shut -- x
expect "try: one question about everything, and it is all said" 1 "that is a closed program, something to be built, and 5.1 GiB. Pass --yes" -- try both -- x
expect "try --yes: a closed one, allowed for this once" 0 "tool ran" -- try shut --yes -- x
if grep -q -- "--impure nixpkgs#shut" "$work/tried" && ! grep -q -- "--impure nixpkgs#tool" "$work/tried"; then pass "try: only a closed one is asked for differently"; else fail "try asked: $(cat "$work/tried")"; fi
expect "try --clean: an empty home folder" 0 "tool ran in ${TMPDIR:-/tmp}/tlonix-try." -- try tool --clean -- x
if [ -z "$(find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'tlonix-try.*' -user "$(id -u)" 2>/dev/null)" ]; then pass "try --clean: thrown away afterwards"; else fail "a folder of try is still there"; fi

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

# This computer: a laptop, made up, with every number in it that must stay there.
put() { mkdir -p "$(dirname "$work/$1")" && printf '%b' "$2" >"$work/$1"; }
device() { # <what in class/> <driver>: a device with a driver
  mkdir -p "$work/sys/$1/device" "$work/drivers/$2"
  ln -sfn "$work/drivers/$2" "$work/sys/$1/device/driver"
}
no_line "this computer: an empty one is no error" "command not found" "$tlonix" doctor
expect "this computer: no maker's name" 0 "ok    computer: it does not say what it is" -- "$tlonix" doctor
expect "this computer: a desktop without Wi-Fi is no trouble" 0 "ok    Wi-Fi: none found" -- "$tlonix" doctor
expect "this computer: no card that draws" 0 "warn  drawing: no graphics card that can draw; the processor does it" -- "$tlonix" doctor
put sys/class/dmi/id/sys_vendor "LENOVO\n"
put sys/class/dmi/id/product_name "20XW004AGE\n"
put sys/class/dmi/id/product_version "ThinkPad X1 Carbon Gen 9\n"
put sys/class/dmi/id/bios_date "05/03/2021\n"
line "this computer: BIOS is said" "  warn  start: the old way (BIOS), which Tlonix has not been tried with" "$tlonix" doctor
put sys/class/dmi/id/product_serial "PF2SECRET\n"
put sys/class/dmi/id/product_uuid "4c4c4544-secret\n"
put sys/class/dmi/id/chassis_asset_tag "ASSETSECRET\n"
put proc/cpuinfo "processor\t: 0\nmodel name\t: 11th Gen Intel(R) Core(TM) i7-1165G7 @ 2.80GHz\n"
put proc/meminfo "MemTotal:       16116000 kB\n"
put sys/firmware/efi/efivars/SecureBoot-8be4df61-93ca-11d2-aa0d-00e098032b8c '\006\000\000\000\001'
mkdir -p "$work/sys/class/drm/renderD128"
device class/net/wlx0a1b2c3d4e5f iwlwifi
mkdir -p "$work/sys/class/net/wlx0a1b2c3d4e5f/phy80211"
put sys/class/net/wlx0a1b2c3d4e5f/address "0a:1b:2c:3d:4e:5f\n"
put sys/class/net/wlx0a1b2c3d4e5f/type "1\n"
put sys/class/net/enx0a1b2c3d4e60/type "1\n"
device class/net/enx0a1b2c3d4e60 r8152
device class/bluetooth/hci0 btusb
put sys/class/rfkill/rfkill0/type "bluetooth\n"
put sys/class/rfkill/rfkill0/soft "1\n"
put sys/class/rfkill/rfkill0/hard "0\n"
put proc/asound/pcm "00-00: ALC287 Analog : ALC287 Analog : playback 1 : capture 1\n00-03: HDMI 0 : HDMI 0 : playback 1\n"
device class/video4linux/video0 uvcvideo
put sys/bus/usb/devices/3-3/idVendor "06cb\n"
put sys/bus/usb/devices/3-3/idProduct "00fc\n"
put sys/bus/usb/devices/3-3/serial "USBSECRET\n"
put sys/class/power_supply/BAT0/type "Battery\n"
put sys/class/power_supply/BAT0/energy_full "45600\n"
put sys/class/power_supply/BAT0/energy_full_design "57000\n"
put sys/class/power_supply/BAT0/charge_control_end_threshold "80\n"
put sys/class/power_supply/BAT0/serial_number "4711SECRET\n"
put sys/power/state "freeze mem disk\n"
put sys/power/mem_sleep "[s2idle] deep\n"
put sys/power/suspend_stats/success "3\n"
put sys/power/suspend_stats/fail "0\n"
cat >"$work/expected" <<'LINES'
  ok    computer: LENOVO ThinkPad X1 Carbon Gen 9 (20XW004AGE), its firmware from 2021
  ok    processor and memory: 11th Gen Intel(R) Core(TM) i7-1165G7 @ 2.80GHz, 15 GiB
  ok    start: UEFI, with Secure Boot on
  ok    drawing: there is a graphics card that can draw the desktop
  ok    Wi-Fi: here (iwlwifi)
  ok    network by cable: here (r8152)
  ok    Bluetooth: here (btusb), switched off in the settings
  ok    sound, playing: here
  ok    sound, recording: here
  ok    camera: here (uvcvideo)
  ok    fingerprint reader: here, and Linux can use it (add a finger in System Settings, Users)
  ok    battery: holds 80% of what it held when new; charging can stop at a limit (now 80%)
  ok    sleep: the light kind (s2idle); it also has the deep one (S3); slept and woke 3 times since the start
LINES
"$tlonix" doctor 2>&1 | sed -n '/^This computer:$/,$p' | sed '1d; /  firmware: /d' >"$work/said"
if diff "$work/expected" "$work/said"; then pass "this computer: every part, with a verdict"; else fail "this computer: other lines than expected"; fi
json "this computer: in --json too" "any(c['says'].startswith('Wi-Fi: here') for c in d['checks'])" "$tlonix" doctor --json
echo 's "OpenGL renderer string: llvmpipe (LLVM 21)\nmore"' >"$work/kwin"
expect "this computer: a desktop drawn by the processor" 0 "warn  drawing: the processor draws the desktop" -- env WAYLAND_DISPLAY=wayland-0 "$tlonix" doctor
echo 's "OpenGL renderer string: Mesa Intel(R) Xe Graphics\nmore"' >"$work/kwin"
line "this computer: and by the card" "  ok    drawing: the graphics card draws the desktop" env WAYLAND_DISPLAY=wayland-0 "$tlonix" doctor
printf '#!/bin/sh\necho "iwlwifi 0000:00:14.3: Direct firmware load for iwlwifi-so-a0.ucode failed with error -2"\n' >"$work/bin/journalctl"
expect "this computer: firmware that is missing" 0 "warn  firmware: the kernel looked for these files and did not find them: iwlwifi-so-a0.ucode" -- "$tlonix" doctor

# The report: the same lines in a file, and nothing in it that says whose it is.
printf '[user]\n  name = Ada Lovelace\n  email = ada@example.org\n' >"$HOME/.gitconfig"
rm -f "$HOME"/tlonix-report-*
expect "report: says where it is, and that nothing was sent" 0 "Nothing was sent." -- "$tlonix" doctor --report
report=$(ls "$HOME"/tlonix-report-*.txt)
if grep -qF "computer: LENOVO ThinkPad" "$report" && grep -q "Linux " "$report" && grep -q "closing the lid" "$report"; then pass "report: holds the computer"; else fail "report: $(cat "$report")"; fi
if grep -iE "secret|0a:?1b:?2c|lovelace|ada@|$work" "$report" || grep -wF -e "$(id -un)" -e "$(uname -n)" "$report"; then fail "report: holds what it must not"; else pass "report: no serial number, address or name"; fi
expect "report: a second one does not write over the first" 0 "-2.txt" -- "$tlonix" doctor --report
expect "report: a file that is there is left alone" 1 "is there already" -- "$tlonix" doctor --report "$report"
expect "report: a wrong word is no file name" 1 "takes a file, not --json" -- "$tlonix" doctor --report --json
expect "report: a folder that is not there" 1 "tlonix: could not write $work/none/r.txt" -- "$tlonix" doctor --report "$work/none/r.txt"
expect "report: a name with a space" 0 "Nothing was sent." -- "$tlonix" doctor --report "$work/my report.txt"
ln -s "$work/elsewhere" "$work/a-link"
expect "report: not through a link" 1 "could not write" -- "$tlonix" doctor --report "$work/a-link"
# (No file may grow: what a full disk does.)
expect "report: a full disk" 1 "is the disk full?" -- bash -c 'trap "" XFSZ; ulimit -f 0; exec "$@"' - "$tlonix" doctor --report "$work/full.txt"
if [ -e "$work/full.txt" ] || [ -e "$work/elsewhere" ]; then fail "report: something was left behind"; else pass "report: nothing is left behind"; fi
rm -f "$HOME/.gitconfig" "$HOME"/tlonix-report-*

# What no driver took, and a reader Linux cannot use.
rm -r "$work/sys/class/net/wlx0a1b2c3d4e5f"
card 00:14.3 0x028000 0x8086 0xa0f0
expect "this computer: Wi-Fi without a driver" 0 "warn  Wi-Fi: Wi-Fi 6 AX201" -- "$tlonix" doctor
rm -r "$work/pci"
expect "this computer: a laptop without Wi-Fi is worth a word" 0 "warn  Wi-Fi: none found" -- "$tlonix" doctor
put sys/bus/usb/devices/3-3/idVendor "0a5c\n"
put sys/bus/usb/devices/3-3/idProduct "5843\n"
expect "this computer: a reader Linux cannot use" 0 "warn  fingerprint reader: here, of a kind Linux cannot use yet" -- "$tlonix" doctor
put sys/power/suspend_stats/fail "1\n"
expect "this computer: a sleep that failed" 0 "since the start; 1 time it could not" -- "$tlonix" doctor
printf '#!/bin/sh\nexit 0\n' >"$work/bin/journalctl"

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
