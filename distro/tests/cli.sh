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

export WORK=$work HOME="$work/home"
export PATH="$work/bin:$PATH"
export TLONIX_PROFILE="$work/profiles/system" TLONIX_CURRENT_SYSTEM="$work/current" TLONIX_BOOTED_SYSTEM="$work/booted"
export TLONIX_OS_RELEASE="$work/os-release" TLONIX_CLI_CONF="$work/cli.conf" TLONIX_PENDING="$work/pending.json"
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
expect "shell: anything else is refused" 1 "plain, comfort or status" -- "$tlonix" shell loud

# ── doctor ──────────────────────────────────────────────────────────────────
expect "doctor: Tlonix" 0 "ok    this is Tlonix" -- "$tlonix" doctor
expect "doctor: the flake" 0 "ok    the machine's flake: $work/flake#tlonix" -- "$tlonix" doctor
expect "doctor: nix with flakes" 0 "flakes switched on" -- "$tlonix" doctor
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
