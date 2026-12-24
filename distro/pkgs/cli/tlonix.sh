# tlonix: one command for a Tlonix machine.
#
#   tlonix status                 this machine: generation, NixOS, flake, World
#   tlonix update [--yes]         update the flake's inputs and switch to the new system
#   tlonix rollback [--yes]       switch back to the system before
#   tlonix generations            the earlier systems, and which one runs
#   tlonix world list             the Worlds, and which one each desktop shows
#   tlonix world set <World>      show a World (or next, today, none)
#   tlonix virgil                 open Virgil, the guide
#   tlonix ask WORDS              ask Virgil from here; a pipe goes along
#   tlonix explain                why the last command here failed
#   tlonix settings|programs|keys|playing   how this computer is, in words or --json
#   tlonix code [helper]          your coding helper, in this folder
#   tlonix agents                 what the coding helpers know of this computer
#   tlonix mcp                    this computer for a coding helper (MCP, on stdin)
#   tlonix shell plain|comfort    the terminal with nothing added, or with it
#   tlonix doctor                 basic checks, each with ok, warn or FAIL
#   tlonix help [command]         this help, or the help of one command
#
# Where the machine's flake is, and the name of its configuration in it, come
# from /etc/tlonix/cli.conf (written by the Tlonix module from
# tlonix.updates.flake and tlonix.updates.configuration). TLONIX_FLAKE_DIR and
# TLONIX_CONFIGURATION in the environment win over that file.

set -uo pipefail

version="0.2.0-preview"
profile="${TLONIX_PROFILE:-/nix/var/nix/profiles/system}"
current="${TLONIX_CURRENT_SYSTEM:-/run/current-system}"
booted="${TLONIX_BOOTED_SYSTEM:-/run/booted-system}"
osrelease="${TLONIX_OS_RELEASE:-/etc/os-release}"
conf="${TLONIX_CLI_CONF:-/etc/tlonix/cli.conf}"
pending="${TLONIX_PENDING:-/var/lib/tlonix/update/pending.json}"

conf_value() {
  [ -r "$conf" ] || return 0
  sed -n "s/^$1=//p" "$conf" | tail -1
}
flake_dir="${TLONIX_FLAKE_DIR:-$(conf_value flake)}"
flake_dir="${flake_dir:-/etc/nixos}"
host="${TLONIX_CONFIGURATION:-$(conf_value configuration)}"
host="${host:-tlonix}"

die() {
  echo "tlonix: $*" >&2
  exit 1
}

have() { command -v "$1" >/dev/null 2>&1; }

is_help() {
  case "${1:-}" in -h | --help) return 0 ;; esac
  return 1
}

# The generation number a system profile link names: system-42-link -> 42.
gen_of() {
  local link
  link=$(readlink "$1" 2>/dev/null) || return 1
  link=${link##*/}
  case "$link" in
    system-*-link)
      link=${link#system-}
      echo "${link%-link}"
      ;;
    *) return 1 ;;
  esac
}

os_field() {
  [ -r "$osrelease" ] || return 0
  sed -n "s/^$1=//p" "$osrelease" | tail -1 | sed 's/^"//; s/"$//'
}

# The part that speaks with Virgil and with coding helpers (distro/pkgs/agents).
# It asks this same command for what it reads, so there is one answer.
agents() {
  have tlonix-agents || die "this part of tlonix is not here (tlonix-agents)"
  TLONIX_CLI="$0" tlonix-agents "$@"
}

# ── help ────────────────────────────────────────────────────────────────────
help_main() {
  cat <<HELP
tlonix $version: one command for a Tlonix machine

Usage: tlonix <command> [options]
       tlonix <command> --help      what one command does

Commands:
  status        this machine: the generation that runs, NixOS, the flake, the World
  update        update the flake's inputs and switch to the new system (asks first)
  rollback      switch back to the system before (asks first)
  generations   the earlier systems, and which one runs
  world         list the Worlds, or show one: tlonix world list | set <World>
  settings      the desktop's settings, as they are now
  programs      the programs in the menu, and what was added with Virgil
  keys          every key of this desktop, and what it does
  playing       what plays now
  virgil        open Virgil, the guide (also Meta+Space)
  ask           ask Virgil a question here; a pipe goes along with it
  explain       why the last command in this terminal failed
  code          your coding helper (Claude Code, Codex, ...) in this folder
  agents        what the coding helpers know of this computer, and give them more
  mcp           this computer for a coding helper (it starts this by itself)
  shell         the terminal with nothing added, or with it: plain | comfort
  doctor        basic checks of this machine, each with ok, warn or FAIL
  help          this help

Options:
  -h, --help    show help
  --version     show the version
HELP
}

help_status() {
  cat <<'HELP'
Usage: tlonix status [--json]

Shows this machine: whether it is Tlonix, the generation in use (and the one
installed for the next start, if it differs), the NixOS version, the machine's
flake and the commits its flake.lock pins (NixOS, Tlonix), the update that is
ready, if there is one, and the World each desktop shows.

Nothing is changed.
HELP
}

help_update() {
  cat <<HELP
Usage: tlonix update [--yes]

Updates the machine's flake and switches to the system built from it:

  nix flake update --flake $flake_dir
  sudo nixos-rebuild switch --flake $flake_dir#$host

Both commands are printed before they run, and nothing runs until you answer
y. --yes answers for you. The inputs are moved as the owner of the flake's
folder, as the automatic update does.

The flake is $flake_dir and the configuration $host, from $conf
(tlonix.updates.flake, tlonix.updates.configuration); TLONIX_FLAKE_DIR and
TLONIX_CONFIGURATION in the environment win over that file.
HELP
}

help_rollback() {
  cat <<'HELP'
Usage: tlonix rollback [--yes]

Switches back to the system before the last change:

  sudo nixos-rebuild switch --rollback --no-reexec

The command is printed before it runs, and nothing runs until you answer y.
--yes answers for you. Earlier systems are also in the boot menu, and
"tlonix generations" lists them.

A person's own desktop (wallpaper, colours) lives in their home folder and is
not changed by a rollback.
HELP
}

help_generations() {
  cat <<'HELP'
Usage: tlonix generations [--json]

Lists the earlier systems NixOS kept, as "nixos-rebuild list-generations"
does: number, date, NixOS version, kernel, and (current) for the one in use.

Nothing is changed.
HELP
}

help_world() {
  cat <<'HELP'
Usage: tlonix world [list] [--json]
       tlonix world set <World>

The Worlds are the landscapes under the sky on the Tlonix desktop.

  list          the Worlds there are, and which one each desktop shows now
  set <World>   show a World on every desktop; also next (the next one),
                today (the World of the day) and none (the sky alone)

"tlonix world" alone is "tlonix world list".
HELP
}

help_world_list() {
  cat <<'HELP'
Usage: tlonix world list [--json]

Lists the Worlds this machine's wallpaper holds, and what each desktop shows
now (through tlonix-sky, which needs the Plasma desktop running).

Nothing is changed.
HELP
}

help_world_set() {
  cat <<'HELP'
Usage: tlonix world set <World>

Shows a World on every desktop that shows the Tlonix Sky, for today.
Besides the Worlds "tlonix world list" names:

  next    on to the next World
  today   back to the World of the day
  none    the sky alone

It runs "tlonix-sky world <World>".
HELP
}

help_virgil() {
  cat <<'HELP'
Usage: tlonix virgil [WHAT YOU WANT]

Opens Virgil, the guide, as an app window: say or touch what you want, and the
desktop changes as you go. Keep writes it down, Undo puts it back.

With words, he is told them:   tlonix virgil install ripgrep
"tlonix virgil listen" opens him listening, as Meta+Alt+Space does.
A change to the system is shown first and waits for your yes.

It runs "tlonix-guide open", with words "tlonix-guide ask". If Virgil's service
is not running, it is started first (systemctl --user start tlonix-guide).
Meta+Space opens him too.
HELP
}

help_doctor() {
  cat <<'HELP'
Usage: tlonix doctor [--json]

Basic checks of this machine, each printed with ok, warn or FAIL:

  - this is Tlonix (/etc/os-release)
  - the system that runs, and whether a newer one waits for the next start
  - the machine's flake is there and readable
  - nix, with flakes switched on
  - failed systemd services
  - free space on /nix/store and /boot
  - the automatic updates (tlonix-update.timer), if installed
  - the wallpaper's command (tlonix-sky) and Virgil (tlonix-guide)

Exits with 1 when a check says FAIL. Nothing is changed.
HELP
}

help_help() {
  cat <<'HELP'
Usage: tlonix help [command]

Shows the help of tlonix, or of one command (status, update, rollback,
generations, world, settings, programs, keys, playing, virgil, ask, explain,
code, agents, mcp, shell, doctor).
HELP
}

help_settings() {
  cat <<'HELP'
Usage: tlonix settings [WORDS] [--json]

The settings of the desktop Virgil knows, with their values now; with words,
only those that have them:   tlonix settings touchpad

Virgil has to be running. Nothing is changed; to change one, tell him.
HELP
}

help_programs() {
  cat <<'HELP'
Usage: tlonix programs [WORDS] [--json]

The programs in the menu, and the packages added with Virgil; with words, only
those that have them:   tlonix programs browser

Nothing is changed. To get one: tlonix virgil install <name>
HELP
}

help_keys() {
  cat <<'HELP'
Usage: tlonix keys [--json]

Every key of this desktop and what it does, as it is on this computer now.
(Meta+K shows them in a window.) Nothing is changed.
HELP
}

help_playing() {
  cat <<'HELP'
Usage: tlonix playing [--json]

What plays now: the player, the title, and by whom. Nothing is changed.
HELP
}

help_ask() {
  cat <<'HELP'
Usage: tlonix ask WHAT YOU WANT TO KNOW [--json]

Asks Virgil and prints his answer here. What comes through a pipe goes along:

  journalctl -b -p err | tlonix ask is any of this serious

Your words, and the pipe, go to the model you chose in Virgil, on this
computer or online, and to no other; it says which before the answer comes.
What looks like a password or a key is taken out of the pipe first, as well as
a program can tell. A change to the system waits for your yes in his window.

Ends with 3 when he is busy, 4 when he is not running, 130 when stopped with Ctrl+C.
HELP
}

help_explain() {
  cat <<'HELP'
Usage: tlonix explain [--yes]
       tlonix explain crash [PROGRAM] [--yes]

Why the last command in this terminal failed, in plain words, and what to type.
"crash" is about the last program that crashed instead.

It shows everything it would send, and to which model, and sends it only after
your y. That is the command, how it ended, the folder and, in the Tlonix
terminal, what the command said. Nothing is sent before you ask, and nothing
is written down: the terminal itself remembers the command until it closes.
HELP
}

help_agents() {
  cat <<'HELP'
Usage: tlonix agents [list | running] [--json]
       tlonix agents add <helper> [--yes]
       tlonix agents remove <helper> [--yes]

What the coding helpers on this computer know of it. Claude Code, Codex and
opencode read by themselves how a Tlonix computer works: /etc/tlonix/AGENTS.md
(tlonix.agents.instructions = false; in the configuration leaves it out).

  running   the helpers at work now: where, and since when
  add       lets a helper read how this computer is, and propose changes that
            wait for your yes in Virgil. It shows what it would write in your
            own files, and asks first.
  remove    takes the same out again
HELP
}

help_mcp() {
  cat <<'HELP'
Usage: tlonix mcp

This computer for a coding helper, over the Model Context Protocol. The helper
starts it by itself after "tlonix agents add <helper>"; it speaks on standard
input and output and opens no port.

The helper can read what tlonix says with --json: status, doctor, settings,
programs, keys and playing. It can propose a change to the system, which Virgil
builds and shows you; only you can say yes.
HELP
}

# ── status ──────────────────────────────────────────────────────────────────
# The same, for a program: what is not known is null.
status_json() {
  local folder=no owner="" rev="" dirty="" lock='{}' next="" sky=""
  [ -e "$profile" ] && [ "$(readlink -f "$profile")" != "$(readlink -f "$current")" ] && next=$(readlink -f "$profile")
  if [ -f "$flake_dir/flake.nix" ]; then
    folder=yes
    owner=$(stat -c %U "$flake_dir" 2>/dev/null || true)
    if [ -r "$flake_dir/flake.lock" ]; then
      lock=$(jq -c '.nodes as $n | [.nodes.root.inputs | to_entries[] | select(.value | type == "string")
        | {key, value: ($n[.value].locked // {} | {rev: (.rev // .narHash), date: (.lastModified // null | if . then strftime("%Y-%m-%d") else . end)})}]
        | from_entries' "$flake_dir/flake.lock" 2>/dev/null || echo '{}')
    fi
    if git -C "$flake_dir" rev-parse --git-dir >/dev/null 2>&1; then
      rev=$(git -C "$flake_dir" log -1 --format=%h 2>/dev/null || true)
      dirty=$(git -C "$flake_dir" status --porcelain 2>/dev/null | grep -c . || true)
    fi
  fi
  if have tlonix-sky; then sky=$(tlonix-sky 2>/dev/null | grep World || true); fi
  jq -n \
    --arg name "$(os_field PRETTY_NAME)" --arg variant "$(os_field VARIANT_ID)" \
    --arg generation "$(gen_of "$profile")" --arg running "$(readlink -f "$current")" \
    --arg nixos "$(cat "$current/nixos-version" 2>/dev/null)" --arg next "$next" \
    --arg ready "$(jq -r '.at // "yes"' "$pending" 2>/dev/null)" \
    --arg dir "$flake_dir" --arg host "$host" --arg there "$folder" --arg owner "$owner" \
    --arg rev "$rev" --arg dirty "$dirty" --argjson inputs "$lock" --arg sky "$sky" '
    def known: if . == "" then null else . end;
    { system: ($name | known), tlonix: ($variant == "tlonix"),
      generation: ($generation | known | if . then tonumber else . end),
      running: ($running | known), nixos: ($nixos | known),
      nextStart: ($next | known), updateReady: ($ready | known),
      flake: { folder: $dir, configuration: $host, there: ($there == "yes"), owner: ($owner | known), inputs: $inputs,
        lastCommit: ($rev | known), uncommittedFiles: ($dirty | known | if . then tonumber else . end) },
      desktop: ($sky | split("\n") | map(select(. != ""))) }'
}

cmd_status() {
  local a
  for a in "$@"; do is_help "$a" && { help_status; return 0; }; done
  [ "$*" != --json ] || { status_json; return; }
  [ $# -eq 0 ] || die "status takes no arguments (see: tlonix status --help)"

  local name variant gen
  name=$(os_field PRETTY_NAME)
  variant=$(os_field VARIANT_ID)
  if [ "$variant" = tlonix ]; then
    echo "System:       ${name:-Tlonix}"
  else
    echo "System:       ${name:-unknown} (not Tlonix: VARIANT_ID is '${variant:-unset}')"
  fi

  if gen=$(gen_of "$profile"); then
    echo "Generation:   $gen"
  else
    echo "Generation:   unknown (no $profile)"
  fi
  if [ -e "$current" ]; then
    echo "Running:      $(readlink -f "$current")"
  fi
  if [ -r "$current/nixos-version" ]; then
    echo "NixOS:        $(cat "$current/nixos-version")"
  elif have nixos-version; then
    echo "NixOS:        $(nixos-version 2>/dev/null)"
  fi
  if [ -e "$profile" ] && [ -e "$current" ] && [ "$(readlink -f "$profile")" != "$(readlink -f "$current")" ]; then
    echo "Next start:   $(readlink -f "$profile") (installed, used from the next start)"
  fi
  if [ -e "$booted" ] && [ -e "$current" ] && [ "$(readlink -f "$booted")" != "$(readlink -f "$current")" ]; then
    echo "Started:      $(readlink -f "$booted") (the running system changed since start)"
  fi
  if [ -r "$pending" ] && have jq; then
    echo "Update ready: $(jq -r '.at // "yes"' "$pending" 2>/dev/null) (use it now: Virgil, or systemctl start tlonix-update-apply)"
  fi

  if [ -f "$flake_dir/flake.nix" ]; then
    local owner
    owner=$(stat -c %U "$flake_dir" 2>/dev/null || echo '?')
    echo "Flake:        $flake_dir#$host (owner $owner)"
    if [ -r "$flake_dir/flake.lock" ] && have jq; then
      jq -r '
        .nodes as $n | .nodes.root.inputs | to_entries[]
        | select(.value | type == "string")
        | .key as $k | $n[.value].locked // empty
        | "    \($k): \(.rev // .narHash // "?")"
          + (if .lastModified then " (\(.lastModified | strftime("%Y-%m-%d")))" else "" end)
      ' "$flake_dir/flake.lock" 2>/dev/null | sed '1i\  pinned in flake.lock:'
    elif [ -f "$flake_dir/flake.lock" ]; then
      echo "  flake.lock: not readable by $(id -un)"
    fi
    if have git && git -C "$flake_dir" rev-parse --git-dir >/dev/null 2>&1; then
      local rev dirty
      rev=$(git -C "$flake_dir" log -1 --format='%h %cs' 2>/dev/null || true)
      dirty=$(git -C "$flake_dir" status --porcelain 2>/dev/null | grep -c . || true)
      [ -n "$rev" ] && echo "  last commit: $rev, $dirty changed file(s) not committed"
    fi
  else
    echo "Flake:        none at $flake_dir (set TLONIX_FLAKE_DIR if it is elsewhere)"
  fi

  if have tlonix-sky; then
    local sky
    sky=$(tlonix-sky 2>/dev/null || true)
    if [[ "$sky" == *World* ]]; then
      echo "$sky" | sed '1s/^/Desktop:      /; 1!s/^/              /'
    else
      echo "Desktop:      the wallpaper did not answer (is Plasma running?)"
    fi
  fi
  return 0
}

# ── update and rollback ─────────────────────────────────────────────────────
# Asks, unless --yes; refuses when there is no terminal to ask on.
confirm() {
  local yes=$1 answer=""
  [ "$yes" = yes ] && return 0
  if [ ! -t 0 ]; then
    echo "tlonix: nothing was changed. Pass --yes to run this without asking." >&2
    exit 1
  fi
  printf 'Run this? [y/N] '
  read -r answer || answer=""
  case "$answer" in
    y | Y | yes | YES | Yes) return 0 ;;
    *)
      echo "Nothing was changed."
      exit 1
      ;;
  esac
}

show_cmd() {
  printf '  '
  printf '%q ' "$@"
  echo
}

cmd_update() {
  local yes=no a
  for a in "$@"; do
    case "$a" in
      -h | --help) help_update; return 0 ;;
      -y | --yes) yes=yes ;;
      *) die "update: unknown option '$a' (see: tlonix update --help)" ;;
    esac
  done
  [ -f "$flake_dir/flake.nix" ] || die "no flake.nix in $flake_dir (set TLONIX_FLAKE_DIR to the folder of this machine's flake)"
  have nix || die "nix is not here"
  have nixos-rebuild || die "nixos-rebuild is not here (this is not a NixOS machine?)"

  # The inputs are moved as the folder's owner, as the automatic update does:
  # git and nix refuse a repository that belongs to someone else.
  local owner me update_cmd rebuild_cmd
  owner=$(stat -c %U "$flake_dir" 2>/dev/null || echo root)
  me=$(id -un)
  update_cmd=(nix flake update --flake "$flake_dir")
  if [ "$owner" != "$me" ]; then
    if [ "$owner" = root ]; then
      update_cmd=(sudo nix flake update --flake "$flake_dir")
    else
      update_cmd=(sudo -u "$owner" -H nix flake update --flake "$flake_dir")
    fi
  fi
  rebuild_cmd=(nixos-rebuild switch --flake "$flake_dir#$host")
  [ "$(id -u)" -eq 0 ] || rebuild_cmd=(sudo "${rebuild_cmd[@]}")

  echo "This will run:"
  show_cmd "${update_cmd[@]}"
  show_cmd "${rebuild_cmd[@]}"
  confirm "$yes"

  "${update_cmd[@]}" || die "updating the flake's inputs failed; the system was not changed"
  "${rebuild_cmd[@]}" || die "nixos-rebuild failed; the system that runs is unchanged"
}

cmd_rollback() {
  local yes=no a
  for a in "$@"; do
    case "$a" in
      -h | --help) help_rollback; return 0 ;;
      -y | --yes) yes=yes ;;
      *) die "rollback: unknown option '$a' (see: tlonix rollback --help)" ;;
    esac
  done
  have nixos-rebuild || die "nixos-rebuild is not here (this is not a NixOS machine?)"
  local cmd=(nixos-rebuild switch --rollback --no-reexec)
  [ "$(id -u)" -eq 0 ] || cmd=(sudo "${cmd[@]}")
  echo "This will run:"
  show_cmd "${cmd[@]}"
  confirm "$yes"
  "${cmd[@]}" || die "the rollback failed"
}

cmd_generations() {
  local a
  for a in "$@"; do is_help "$a" && { help_generations; return 0; }; done
  if [ "$*" = --json ]; then
    local link gen at
    for link in "${profile%/*}"/system-*-link; do
      gen=$(gen_of "$link") || continue
      at=$(stat -c %Y "$link" 2>/dev/null) || continue
      jq -n --argjson n "$gen" --argjson at "$at" --arg v "$(cat "$link/nixos-version" 2>/dev/null)" --arg now "$(gen_of "$profile")" \
        '{generation: $n, made: ($at | todate), nixos: (if $v == "" then null else $v end), current: ($now == ($n | tostring))}'
    done | jq -s '{generations: sort_by(-.generation)}'
    return
  fi
  [ $# -eq 0 ] || die "generations takes no arguments (see: tlonix generations --help)"
  if have nixos-rebuild; then
    nixos-rebuild list-generations
  elif have nix-env && [ -e "$profile" ]; then
    nix-env --list-generations -p "$profile"
  else
    die "no system generations here (no nixos-rebuild, no $profile)"
  fi
}

# ── worlds ──────────────────────────────────────────────────────────────────
# The Worlds the installed wallpaper holds. First from the registry the
# wallpaper's build writes beside it (contents/ui/registry.js, in the system
# profile, the system, or the user's own Plasma folder); then from the list
# written into the installed tlonix-sky script (worlds="..."); last, from
# tlonix-sky's help line.
registry_ids() {
  local f sky reg
  sky=$(command -v tlonix-sky 2>/dev/null) && sky=$(readlink -f "$sky")
  for f in \
    /run/current-system/sw/share/plasma/wallpapers/com.tlonix.sky/contents/ui/registry.js \
    ${sky:+"${sky%/bin/tlonix-sky}/share/plasma/wallpapers/com.tlonix.sky/contents/ui/registry.js"} \
    "${XDG_DATA_HOME:-$HOME/.local/share}/plasma/wallpapers/com.tlonix.sky/contents/ui/registry.js"; do
    [ -r "$f" ] || continue
    reg=$(sed '1,/^var REGISTRY = /d' "$f" | sed '$ s/;[[:space:]]*$//')
    jq -r '.worlds[].id' <<<"$reg" 2>/dev/null | tr '\n' ' ' | sed 's/ $//'
    return 0
  done
  return 1
}

script_ids() {
  local sky
  sky=$(command -v tlonix-sky 2>/dev/null) || return 1
  sky=$(readlink -f "$sky")
  [ -r "$sky" ] || return 1
  sed -n 's/^worlds="\(.*\)"$/\1/p' "$sky" | head -1
}

world_ids() {
  local ids
  ids=$(registry_ids || true)
  [ -n "$ids" ] || ids=$(script_ids || true)
  [ -n "$ids" ] || ids=$(tlonix-sky --help 2>/dev/null | sed -n 's/^ *tlonix-sky world <a World> *//p' | head -1)
  echo "$ids"
}

cmd_world_list() {
  local a
  for a in "$@"; do is_help "$a" && { help_world_list; return 0; }; done
  if [ "$*" = --json ]; then
    have tlonix-sky || die "tlonix-sky is not here: the Tlonix wallpaper is not installed (tlonix.look.enable)"
    jq -n --arg ids "$(world_ids)" --arg now "$(tlonix-sky 2>/dev/null | grep World)" \
      '{worlds: ($ids | split(" ") | map(select(. != ""))), also: ["next", "today", "none"], now: ($now | split("\n") | map(select(. != "")))}'
    return
  fi
  [ $# -eq 0 ] || die "world list takes no arguments"
  have tlonix-sky || die "tlonix-sky is not here: the Tlonix wallpaper is not installed (tlonix.look.enable)"
  local ids sky
  ids=$(world_ids)
  echo "Worlds: ${ids:-unknown}"
  echo "Also:   next (the next one), today (the World of the day), none (the sky alone)"
  sky=$(tlonix-sky 2>/dev/null || true)
  if [[ "$sky" == *World* ]]; then
    while IFS= read -r line; do echo "Now:    $line"; done <<<"$sky"
  else
    echo "Now:    the wallpaper did not answer (is Plasma running?)"
  fi
}

cmd_world_set() {
  local a
  for a in "$@"; do is_help "$a" && { help_world_set; return 0; }; done
  [ $# -eq 1 ] || die "usage: tlonix world set <World> (see: tlonix world list)"
  have tlonix-sky || die "tlonix-sky is not here: the Tlonix wallpaper is not installed (tlonix.look.enable)"
  tlonix-sky world "$1"
}

cmd_world() {
  local sub=${1:-list}
  if [ $# -gt 0 ]; then shift; fi
  case "$sub" in
    -h | --help | help) help_world ;;
    list) cmd_world_list "$@" ;;
    --json) cmd_world_list --json ;;
    set) cmd_world_set "$@" ;;
    *)
      echo "tlonix world: unknown '$sub' (list or set)" >&2
      help_world >&2
      exit 2
      ;;
  esac
}

# ── virgil ──────────────────────────────────────────────────────────────────
cmd_virgil() {
  local a
  for a in "$@"; do is_help "$a" && { help_virgil; return 0; }; done
  have tlonix-guide || die "tlonix-guide is not here: Virgil is not installed (tlonix.guide.enable)"
  # With words he is told them, without he is opened; "listen" is his key held.
  local -a say=(open)
  if [ "$*" = listen ]; then
    tlonix-guide listen
    return
  fi
  [ $# -eq 0 ] || say=(ask "$*")
  if tlonix-guide "${say[@]}" 2>/dev/null; then
    return 0
  fi
  if have systemctl && systemctl --user start tlonix-guide 2>/dev/null; then
    for _ in 1 2 3 4 5 6 7 8 9 10; do
      sleep 0.5
      if tlonix-guide "${say[@]}" 2>/dev/null; then return 0; fi
    done
  fi
  tlonix-guide "${say[@]}"
}

# ── code ────────────────────────────────────────────────────────────────────
# The helpers looked for, in this order, by the name of their command.
code_helpers="claude codex opencode gemini aider goose"

help_code() {
  cat <<HELP
Usage: tlonix code [helper] [-- arguments for it]
       tlonix code --list
       tlonix code --undo [--yes]

Starts your coding helper in the folder you are in. With no name it is the
one in TLONIX_CODE, or the first of these that is installed:

  $code_helpers

Before it starts, the folder is kept as it is, with the files git ignores, in
~/.local/state/tlonix/before, which only you can read; the last twenty times
stay. --undo shows what has changed since, asks, and puts it back; again, and
it takes that back. (TLONIX_CODE_KEEP=0 keeps nothing.) Not kept, and left as it
is: what can be made again, such as node_modules, files over 20 MB, projects
inside this one, and folders over 1 GB.

Where a helper is already at work in this folder in another session of the
terminal, it offers to go to it.

--list shows which are here, and which are at work. None of them is installed by Tlonix without
your yes: ask Virgil for one by name, or add it to your configuration.
HELP
}

# Goes to the one at work here already, or keeps the folder and starts one.
code_start() {
  local helper=$1
  if have tlonix-agents; then
    if [ $# -eq 1 ] && agents code-back -- "$PWD" "$helper"; then exit 0; fi
    # (Never in the way, but Ctrl+C is meant.)
    agents code-before -- "$PWD" || [ $? -ne 130 ] || exit 130
  fi
  exec "$@"
}

cmd_code() {
  local want="" h
  while [ $# -gt 0 ]; do
    case "$1" in
      --list)
        for h in $code_helpers; do
          if have "$h"; then printf '  here   %s\n' "$h"; else printf '  -      %s\n' "$h"; fi
        done
        if have tlonix-agents; then
          echo "At work:"
          agents agents running
        fi
        return 0
        ;;
      --undo)
        shift
        case "${*:-}" in
          "" | -y | --yes) agents code-undo "$@" -- "$PWD" ;;
          -h | --help) help_code ;;
          *) die "code --undo is for the folder you are in, and takes only --yes" ;;
        esac
        return
        ;;
      --) shift; break ;;
      -*) if is_help "$1"; then help_code; return 0; fi; die "code: unknown option '$1'" ;;
      *) [ -z "$want" ] || die "code takes one helper (arguments for it come after --)"; want=$1; shift ;;
    esac
  done
  want=${want:-${TLONIX_CODE:-}}
  if [ -n "$want" ]; then
    have "$want" || die "'$want' is not installed (see: tlonix code --list)"
    code_start "$want" "$@"
  fi
  for h in $code_helpers; do
    if have "$h"; then code_start "$h" "$@"; fi
  done
  die "no coding helper is installed. Get one: tlonix virgil install claude-code   (or codex, opencode). Then: tlonix code"
}

# ── shell ───────────────────────────────────────────────────────────────────
help_shell() {
  cat <<'HELP'
Usage: tlonix shell [plain | comfort | status]

In a terminal Tlonix adds a few things to the shell: Ctrl+R searches
everything you typed, Alt+C and z go to a folder by a few letters, and the
prompt shows the folder, the branch and what is not saved.

  plain     new terminals have none of it: the shell as it comes
  comfort   new terminals have it again
  status    which of the two it is (the default)

It is your own choice, kept in ~/.config/tlonix/plain-shell; nobody else's
terminal changes. One terminal only: TLONIX_PLAIN=1 bash
HELP
}

cmd_shell() {
  local mark="${XDG_CONFIG_HOME:-$HOME/.config}/tlonix/plain-shell"
  case "${1:-status}" in
    plain)
      mkdir -p "$(dirname "$mark")"
      : >"$mark"
      echo "New terminals are plain from now on. (Back: tlonix shell comfort)"
      ;;
    comfort)
      rm -f "$mark"
      echo "New terminals have Tlonix's comfort again."
      ;;
    status)
      if [ -e "$mark" ]; then echo "plain"; else echo "comfort"; fi
      ;;
    *)
      if is_help "$1"; then help_shell; return 0; fi
      die "shell: plain, comfort or status"
      ;;
  esac
}

# ── doctor ──────────────────────────────────────────────────────────────────
fails=0
doctor_json=no
found() { # found <ok|warn|fail> <text>
  if [ "$doctor_json" = yes ]; then
    jq -cn --arg is "$1" --arg says "$2" '{is: $is, says: $says}'
  elif [ "$1" = fail ]; then
    printf '  FAIL  %s\n' "$2"
  else
    printf '  %-4s  %s\n' "$1" "$2"
  fi
}
ok() { found ok "$*"; }
warn() { found warn "$*"; }
bad() {
  found fail "$*"
  fails=$((fails + 1))
}

free_gib() {
  df -Pk "$1" 2>/dev/null | awk 'NR == 2 { printf "%.1f", $4 / 1048576 }'
}

cmd_doctor() {
  local a
  for a in "$@"; do is_help "$a" && { help_doctor; return 0; }; done
  if [ "$*" = --json ]; then
    doctor_json=yes
    local code=0
    doctor_checks | jq -s '{checks: ., failed: (map(select(.is == "fail")) | length)}' || code=1
    return $code
  fi
  [ $# -eq 0 ] || die "doctor takes no arguments (see: tlonix doctor --help)"
  echo "tlonix doctor"
  if ! doctor_checks; then
    echo "$fails check(s) failed."
    exit 1
  fi
}

doctor_checks() {
  local variant gen
  variant=$(os_field VARIANT_ID)
  if [ "$variant" = tlonix ]; then ok "this is Tlonix ($(os_field PRETTY_NAME))"; else warn "this is not Tlonix (VARIANT_ID is '${variant:-unset}')"; fi

  if [ -e "$current" ]; then
    gen=$(gen_of "$profile" || true)
    ok "a system runs${gen:+ (generation $gen)}: $(readlink -f "$current")"
    if [ -e "$profile" ] && [ "$(readlink -f "$profile")" != "$(readlink -f "$current")" ]; then
      warn "a newer system is installed for the next start: $(readlink -f "$profile")"
    fi
  else
    warn "no $current (not a NixOS machine?)"
  fi

  if [ ! -e "$flake_dir/flake.nix" ]; then
    bad "no flake.nix in $flake_dir: the machine cannot be rebuilt from its description (TLONIX_FLAKE_DIR?)"
  elif [ ! -r "$flake_dir/flake.nix" ]; then
    warn "$flake_dir/flake.nix is not readable by $(id -un)"
  else
    ok "the machine's flake: $flake_dir#$host"
    if [ -f "$flake_dir/flake.lock" ] && [ ! -r "$flake_dir/flake.lock" ]; then
      warn "$flake_dir/flake.lock is not readable by $(id -un)"
    fi
    if ! grep -Eq "nixosConfigurations\.(\"$host\"|$host)([^A-Za-z0-9_-]|$)" "$flake_dir/flake.nix" 2>/dev/null; then
      warn "$flake_dir/flake.nix does not seem to name nixosConfigurations.$host"
    fi
  fi

  if ! have nix; then
    bad "nix is not here"
  elif nix flake --help >/dev/null 2>&1; then
    ok "$(nix --version 2>/dev/null), flakes switched on"
  else
    bad "nix is here, but flakes are not switched on (nix.settings.experimental-features)"
  fi

  if have systemctl && systemctl --failed --no-legend --plain >/dev/null 2>&1; then
    local failed names
    names=$(systemctl --failed --no-legend --plain 2>/dev/null | awk '{ print $1 }' | tr '\n' ' ' || true)
    failed=$(printf '%s' "$names" | wc -w | tr -d ' ')
    if [ "${failed:-0}" -eq 0 ]; then
      ok "no failed systemd services"
    else
      warn "$failed failed systemd service(s): ${names}(systemctl --failed)"
    fi
  fi

  local d g
  for d in /nix/store /boot; do
    [ -d "$d" ] || continue
    g=$(free_gib "$d")
    [ -n "$g" ] || continue
    if awk -v g="$g" 'BEGIN { exit !(g < 1) }'; then
      if [ "$d" = /boot ]; then warn "$d has $g GiB free"; else bad "$d has only $g GiB free (nix store gc)"; fi
    elif awk -v g="$g" 'BEGIN { exit !(g < 5) }'; then
      warn "$d has $g GiB free"
    else
      ok "$d has $g GiB free"
    fi
  done

  if have systemctl && systemctl cat tlonix-update.timer >/dev/null 2>&1; then
    if systemctl is-enabled -q tlonix-update.timer 2>/dev/null; then
      ok "automatic updates are on (tlonix-update.timer)"
    else
      warn "automatic updates are off (tlonix-update.timer is not enabled)"
    fi
  fi

  if have tlonix-sky; then ok "the wallpaper's command is here (tlonix-sky)"; else warn "tlonix-sky is not here (the Tlonix look is off?)"; fi
  if have tlonix-guide; then
    if have systemctl && systemctl --user is-active -q tlonix-guide 2>/dev/null; then
      ok "Virgil is running (tlonix-guide)"
    else
      ok "Virgil is installed (tlonix-guide); his service is not running now"
    fi
  else
    warn "tlonix-guide is not here (Virgil is off?)"
  fi

  [ "$fails" -eq 0 ]
}

# ── dispatch ────────────────────────────────────────────────────────────────
main() {
  local command=${1:-help}
  if [ $# -gt 0 ]; then shift; fi
  case "$command" in
    status) cmd_status "$@" ;;
    update) cmd_update "$@" ;;
    rollback) cmd_rollback "$@" ;;
    generations) cmd_generations "$@" ;;
    world | worlds) cmd_world "$@" ;;
    virgil | guide) cmd_virgil "$@" ;;
    code) cmd_code "$@" ;;
    settings | programs | keys | playing | ask | explain | agents | mcp)
      if is_help "${1:-}"; then "help_$command"; else agents "$command" "$@"; fi
      ;;
    shell) cmd_shell "$@" ;;
    doctor) cmd_doctor "$@" ;;
    help)
      if [ $# -eq 0 ]; then
        help_main
      else
        case "$1" in
          status) help_status ;;
          update) help_update ;;
          rollback) help_rollback ;;
          generations) help_generations ;;
          world) help_world ;;
          virgil | guide) help_virgil ;;
          code) help_code ;;
          settings | programs | keys | playing | ask | explain | agents | mcp) "help_$1" ;;
          shell) help_shell ;;
          doctor) help_doctor ;;
          help) help_help ;;
          *) die "no command '$1' (see: tlonix help)" ;;
        esac
      fi
      ;;
    -h | --help) help_main ;;
    --version | version) echo "tlonix $version" ;;
    *)
      echo "tlonix: unknown command '$command'." >&2
      help_main >&2
      exit 2
      ;;
  esac
}

main "$@"
