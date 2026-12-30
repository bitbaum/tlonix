# tlonix: one command for a Tlonix machine.
#
#   tlonix status                 this machine: generation, NixOS, flake, World
#   tlonix update [--yes]         get the newest versions now, and use them
#   tlonix rollback [--yes]       switch back to the system before
#   tlonix generations            the earlier systems, and which one runs
#   tlonix world list             the Worlds, and which one each desktop shows
#   tlonix world set <World>      show a World (or next, today, none)
#   tlonix virgil                 open Virgil, the guide
#   tlonix ask WORDS              ask Virgil from here; a pipe goes along
#   tlonix explain                why the last command here failed
#   tlonix ports [stop PORT]                what runs on which port
#   tlonix safety [set LEVEL]               how much coding helpers may reach
#   tlonix settings|programs|keys|playing   how this computer is, in words or --json
#   tlonix new NAME [kind]        start a project: a folder, git, its own tools
#   tlonix env [kind]             give the project in this folder its own tools
#   tlonix git                    set git up: your name, your address, a key
#   tlonix backup                 your files, encrypted, on a drive you plug in
#   tlonix code [helper]          your coding helper, in this folder
#   tlonix agents                 what the coding helpers know of this computer
#   tlonix mcp                    this computer for a coding helper (MCP, on stdin)
#   tlonix shell plain|comfort    the terminal with nothing added, or with it
#   tlonix shell colours desktop|dark   terminals light and dark with the desktop, or always dark
#   tlonix account                this computer on your tlonix.com account, if you want
#   tlonix setup                  your apps, look and keys, to take to another computer
#   tlonix doctor                 basic checks, each with ok, warn or FAIL
#   tlonix doctor --report        what this computer is and what works, in a file
#   tlonix help [command]         this help, or the help of one command
#
# Where the machine's flake is, and the name of its configuration in it, come
# from /etc/tlonix/cli.conf (written by the Tlonix module from
# tlonix.updates.flake and tlonix.updates.configuration). TLONIX_FLAKE_DIR and
# TLONIX_CONFIGURATION in the environment win over that file.

set -uo pipefail

version="0.3.0-preview"
profile="${TLONIX_PROFILE:-/nix/var/nix/profiles/system}"
current="${TLONIX_CURRENT_SYSTEM:-/run/current-system}"
booted="${TLONIX_BOOTED_SYSTEM:-/run/booted-system}"
osrelease="${TLONIX_OS_RELEASE:-/etc/os-release}"
conf="${TLONIX_CLI_CONF:-/etc/tlonix/cli.conf}"
pending="${TLONIX_PENDING:-/var/lib/tlonix/update/pending.json}"
update_state="${TLONIX_UPDATE_STATE:-/var/lib/tlonix/update/state.json}"
missing_apps="${TLONIX_MISSING_APPS:-/etc/tlonix/apps-missing.json}"
sys="${TLONIX_SYS:-/sys}"
proc="${TLONIX_PROC:-/proc}"
pci="${TLONIX_PCI:-$sys/bus/pci/devices}"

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

# Whether a program made for other Linuxes starts: the loader it asks for by
# name is there, and is not the one NixOS has only to say that it cannot.
foreign_programs() {
  local loader
  case "$(uname -m)" in
    aarch64) loader=/lib/ld-linux-aarch64.so.1 ;;
    *) loader=/lib64/ld-linux-x86-64.so.2 ;;
  esac
  loader=$(readlink -e "${TLONIX_LOADER:-$loader}" 2>/dev/null) || return 1
  [[ "$loader" != *stub-ld* ]]
}

# This folder's .envrc, or one above it, as direnv sees it: "allowed",
# "waiting" (no yes yet) or "refused"; nothing if there is none. It only asks:
# to load one would run it, and download what it names.
folder_tools() {
  have direnv || return 0
  direnv status --json 2>/dev/null |
    jq -r '.state.foundRC.allowed | if . == 0 then "allowed" elif . == 1 then "waiting" elif . == 2 then "refused" else empty end' 2>/dev/null || true
}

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
  update        get the newest versions now, and use them (asks first)
  rollback      switch back to the system before (asks first)
  generations   the earlier systems, and which one runs
  world         list the Worlds, or show one: tlonix world list | set <World>
  settings      the desktop's settings, as they are now
  programs      the programs in the menu, and what was added with Virgil
  keys          every key of this desktop, and what it does
  playing       what plays now
  colour        pick a colour on the screen; it is copied, as #e8c07a
  web           any website as an app, in a window of its own: add | list | remove
  virgil        open Virgil, the guide (also Meta+Space)
  ask           ask Virgil a question here; a pipe goes along with it
  explain       why the last command in this terminal failed
  try           use a program without installing it: tlonix try blender
  new           start a project: a folder with git and its own tools
  env           give the project in this folder its own tools
  git           set git up: your name, your address, a key
  backup        your files, encrypted, on a drive you plug in; and back again
  code          your coding helper (Claude Code, Codex, ...) in this folder
  ports         what runs on which port, and stop it: tlonix ports stop 3000
  safety        how much of this computer your coding helpers may reach
  agents        what the coding helpers know of this computer, and give them more
  mcp           this computer for a coding helper (it starts this by itself)
  shell         the terminal with nothing added, or with it: plain | comfort
  account       this computer on your tlonix.com account, if you want one: link | unlink
  setup         your apps, look and keys, to take to another computer: save | restore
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
flake and the commits its flake.lock pins (NixOS, Tlonix), how the automatic
updates are going, the update that is ready, if there is one, and the World
each desktop shows.

Nothing is changed.
HELP
}

help_update() {
  cat <<HELP
Usage: tlonix update [--yes]

Gets the newest versions now instead of at the next hourly look, also on
battery or a phone's connection. It asks before it begins, builds them in the
background service (tlonix-update-now.service), says what changed and asks
once more before they are used. "No" there is fine: the next start uses them.

--yes answers both for you.

After they are used, Loki's agent is restarted if it reports no running
task. If it is at work, it is left until the next login, and this says so.

Where the automatic updates are switched off (tlonix.updates.enable = false),
it does the same by hand, prints both commands first, and asks once:

  nix flake update --flake $flake_dir
  sudo nixos-rebuild switch --flake $flake_dir#$host

There the inputs are moved as the owner of the flake's folder.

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
       tlonix doctor --report [FILE]

Basic checks of this machine, each printed with ok, warn or FAIL:

  - this is Tlonix (/etc/os-release)
  - the system that runs, and whether a newer one waits for the next start
  - the machine's flake is there and readable
  - nix, with flakes switched on
  - failed systemd services, the system's and yours
  - free space on /nix/store, and room for new versions on /boot
  - the automatic updates: on or off, and when they last went well
  - apps that were left out, because NixOS no longer has them
  - the graphics card, the driver it runs with, and the line for a better one
  - containers without root (podman, docker), if switched on
  - your files: when they were last backed up (tlonix backup)
  - the wallpaper's command (tlonix-sky) and Virgil (tlonix-guide)
  - for building, only what is here: git, programs made for other Linuxes,
    your coding helper, this folder's own tools, a board on a cable,
    containers, the local model, and the closed programs you agreed to
  - this computer: its model, how it starts, who draws the desktop, Wi-Fi,
    Bluetooth, sound, camera, fingerprint reader, battery, sleep, and
    firmware that is missing

--report writes the part about this computer into a text file in your home
folder (or into FILE), to keep or to post: without serial numbers, network
addresses or names. It sends nothing.

Exits with 1 when a check says FAIL. Nothing is changed.
HELP
}

help_help() {
  cat <<'HELP'
Usage: tlonix help [command]

Shows the help of tlonix, or of one command (status, update, rollback,
generations, world, settings, programs, keys, playing, virgil, ask, explain,
try, new, env, git, backup, code, ports, agents, mcp, shell, account, setup, doctor).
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

help_ports() {
  cat <<'HELP'
Usage: tlonix ports [--all] [--json]
       tlonix ports stop PORT [--yes]

What your own programs answer on: the port, the program, the folder it was
started in, since when, and whether other computers on the network could ask
it. Ports the system picked by itself are left out; --all shows them too.
Nothing is changed by looking.

stop asks the program on that port to end, after your yes. It is never forced.
HELP
}

help_safety() {
  cat <<'HELP'
Usage: tlonix safety [--json]
       tlonix safety set open | protected | locked [FOLDER...] [--json]

How much of this computer your coding helpers may reach: those you start with
tlonix code, and work sent from Loki. Without more it shows the three levels,
what each keeps and what can still go wrong, and which one you have.

set changes it at once, for helpers that start from then on; those at work go
on as they were. Work from Loki follows at once too, or as soon as what is at
work there pauses: its sessions come back with their conversations. The folders are for work from Loki when Locked, and are
remembered: tlonix safety set locked Projects

It does not change what Virgil may do.
HELP
}
help_playing() {
  cat <<'HELP'
Usage: tlonix playing [--json]

What plays now: the player, the title, and by whom. Nothing is changed.
HELP
}

help_colour() {
  cat <<'HELP'
Usage: tlonix colour

The pointer becomes a crosshair: click a point of the screen, and its colour is
copied and printed, as #e8c07a. Esc, or the other button, picks nothing.
The same as Meta+Shift+C.
HELP
}

help_web() {
  cat <<'HELP'
Usage: tlonix web add ADDRESS [NAME]
       tlonix web list [--json]
       tlonix web remove NAME

Any website as an app: in the menu, with its own picture, and in a window of
its own. The site is asked once, for its name and its picture; after that only
when you open it. "remove" takes the entry away; what the site keeps in the
browser (that you are signed in) stays there.

  tlonix web add mail.example.com
  tlonix web add news.example.com/today "The news"
HELP
}

help_ask() {
  cat <<'HELP'
Usage: tlonix ask [--about FILE]… WHAT YOU WANT TO KNOW [--json]

Asks Virgil and prints his answer here. What comes through a pipe goes along:

  journalctl -b -p err | tlonix ask is any of this serious

--about sends a file along, up to four: a text, the text of a PDF, a picture,
or the names of what is in a folder.

  tlonix ask --about letter.pdf what do they want from me

Your words, and what goes along, go to the model you chose in Virgil, on this
computer or online, and to no other; it says which before the answer comes.
What looks like a password or a key is taken out of a text first, as well as a
program can tell; not out of a picture. A change to the system waits for your yes in his window.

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

help_account() {
  cat <<'HELP'
Usage: tlonix account [status] [--json]
       tlonix account link
       tlonix account report
       tlonix account steer [on | off]
       tlonix account unlink

This computer on your account at tlonix.com, so that you see it from anywhere.
Nothing needs an account, and nothing is sent before you link the computer.

  link      shows a short code and opens tlonix.com/link with it filled in; or
            type it there on any device, signed in. You name the computer
            there. No password is typed here. What it will say is shown first,
            and it asks. (Virgil does this for you: "link this computer".)
  status    whether it is linked, and what it said last (the default)
  report    shows what it says, and says it now: its version, how its updates
            are going, and since when. It does so once an hour by itself.
  steer     whether your page may ask a few things of this computer: put an app
            forward (you say yes here), music, volume, another World, lock it,
            say where it is. Off until you switch it on, here.
  unlink    gives the key back. Unlink on your page does the same from there.

The key is in ~/.local/state/tlonix/account.json, which only you can read. It
can say how this computer is, keep your setup and, with "steer on", ask what
you want of this computer; it cannot sign in as you.
HELP
}

help_setup() {
  cat <<'HELP'
Usage: tlonix setup [show [FILE | --account]]
       tlonix setup save [FILE]
       tlonix setup restore [FILE]

Your setup, for another computer: the apps you added with Virgil, the look,
and the keys you changed. One small file that you can read. Your own files,
passwords and what belongs to one computer alone are not in it.

  show      this computer's setup, or the one in FILE or on your account
  save      into FILE; without FILE, on the account this computer is linked to.
            There it is encrypted with a phrase only you know, after you saw
            it and said yes. The five newest are kept; restore asks which.
  restore   shows how the setup differs from this computer, and asks. The look
            and the keys change at once. The apps are a change to the system:
            Virgil builds it and asks you in his window. Nothing is removed.

No account is needed for a FILE.
HELP
}

# ── the updates in words ────────────────────────────────────────────────────
# From the two files the update service writes (distro/modules/updates.nix):
# pending.json, the version that waits, and state.json, how it went.
moment() { { [ -n "$1" ] && date -d "$1" '+%Y-%m-%d %H:%M' 2>/dev/null; } || echo "${1:-(not known when)}"; }
state_of() { jq -r ".$1 // \"\"" "$update_state" 2>/dev/null || true; } # (nothing before the first look)
# For how many whole days it has been tried without going well. (Up to the last
# try, not up to now: a computer that was off for a week had no trouble for a
# week, and tries again before anybody is told.)
days_of_trouble() {
  local since tried
  since=$(state_of since) tried=$(state_of tried)
  [ -n "$since" ] && [ -n "$tried" ] || return 1
  since=$(date -d "$since" +%s 2>/dev/null) && tried=$(date -d "$tried" +%s 2>/dev/null) || return 1
  echo $(((tried - since) / 86400))
}

# "built 2026-12-22 14:02, 3 programs changed", unless that version already runs.
update_ready() {
  [ -r "$pending" ] && have jq || return 1
  local system built n
  system=$(jq -r '.system // ""' "$pending" 2>/dev/null)
  if [ -z "$system" ] || [ "$system" = "$(readlink -f "$current")" ]; then return 1; fi
  built=$(jq -r '.built // ""' "$pending")
  n=$(jq -r '.changes // [] | length' "$pending")
  echo "built $(moment "$built")$([ "$n" = 0 ] || echo ", $n program$([ "$n" = 1 ] || echo s) changed")"
}

# Why the updates do not go on, for a person. (What each word means is said
# in distro/pkgs/updates/note.sh.)
why_in_words() {
  case "$(state_of why)" in
    battery) echo "they wait until the computer is plugged in" ;;
    metered) echo "they wait while the connection counts as a phone's" ;;
    network) echo "there was no network" ;;
    flake) echo "there is no flake.nix in $flake_dir" ;;
    look) echo "the newest versions could not be looked up" ;;
    space) echo "the disk is almost full" ;;
    build) echo "the new version could not be built" ;;
    install) echo "the new version could not be put in the start menu" ;;
    boot) echo "the new version did not start three times, so the one before runs again" ;;
    *) echo "the reason is not known" ;;
  esac
}

updates_in_words() {
  local good
  case "$(state_of result)" in
    ok) echo "up to date, last looked $(moment "$(state_of tried)")" ;;
    waiting) echo "waiting since $(moment "$(state_of since)"): $(why_in_words)" ;;
    failed)
      good=$(state_of good)
      echo "not going on since $(moment "$(state_of since)"): $(why_in_words)$([ -z "$good" ] || echo " (last good: $(moment "$good"))")"
      ;;
    *) echo "not known" ;;
  esac
}

# What a linked computer says to its owner's account (tlonix_agents/account.py
# shows it first, and lib/computers.ts on the website takes nothing else).
report_json() {
  local how=off at="" link
  if update_ready >/dev/null; then
    how=ready
  elif [ -n "${TLONIX_UPDATE_STATE:-}" ] || { have systemctl && systemctl is-enabled -q tlonix-update.timer 2>/dev/null; }; then
    case "$(state_of result)" in ok) how=current ;; failed) how=failed ;; *) how=waiting ;; esac
  fi
  # When the version that runs was put in place: its place in the list, not the store's 1970.
  for link in "${profile%/*}"/system-*-link; do
    if [ -e "$link" ] && [ "$(readlink -f "$link")" = "$(readlink -f "$current")" ]; then at=$(stat -c %Y "$link"); fi
  done
  # (A place made while the clock was wrong has no date worth telling, and the website takes none like it.)
  jq -n --arg version "$(os_field VERSION_ID)" --arg how "$how" --arg at "$at" \
    '($at | tonumber? // 0) as $at | {version: $version, update: $how, updatedAt: (if $at > 1735689600 and $at < now + 3600 then ($at | todate) else null end)}'
}

# Run every hour in a person's session: a notice, once for each trouble. What
# failed is said after a day, since most of it is gone by the next try; what
# waits, after three; a version that went back by itself, at once. (Virgil
# says himself that a phone's connection holds them, and has a button for it.)
notify() {
  busctl --user call org.freedesktop.Notifications /org/freedesktop/Notifications org.freedesktop.Notifications Notify \
    'susssasa{sv}i' Tlonix 0 dialog-information "$1" "$2" 0 0 12000 >/dev/null
}
once() { # an id, a title, a text
  local told="${XDG_STATE_HOME:-$HOME/.local/state}/tlonix/told"
  if grep -qxF -- "$1" "$told" 2>/dev/null; then return 0; fi
  # Where it cannot be written down it is not said: it would be said every hour.
  { mkdir -p "$(dirname "$told")" && : >>"$told"; } 2>/dev/null || return 0
  notify "$2" "$3" || return 0
  echo "$1" >>"$told"
}
cmd_notice() {
  local result why since days gone
  if [ -r "$missing_apps" ] && gone=$(jq -r 'join(", ")' "$missing_apps" 2>/dev/null) && [ -n "$gone" ]; then
    once "missing $gone" "Left out of the update: $gone" "NixOS has no app of that name any more. Everything else goes on as before."
  fi
  [ -r "$update_state" ] || return 0
  result=$(state_of result) why=$(state_of why) since=$(state_of since)
  days=$(days_of_trouble) || return 0
  case "$result:$why" in
    failed:boot)
      once "$since boot" "An update went back by itself" \
        "It did not start three times, so the version before runs again. Nothing of yours changed. A newer one is tried when it is there."
      ;;
    failed:*)
      [ "$days" -ge 1 ] || return 0
      once "$since failed" "Updates are not going on" \
        "For $days day$([ "$days" = 1 ] || echo s) now: $(why_in_words). Your computer goes on as it is, and it is tried again by itself. More: tlonix doctor"
      ;;
    waiting:metered) if [ "${1:-}" = --virgil ]; then return 0; fi ;;&
    waiting:*)
      [ "$days" -ge 3 ] || return 0
      once "$since waiting" "No updates for $days days" "$(why_in_words | sed 's/^./\u&/'). To get them now: tlonix update"
      ;;
  esac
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
  local ready
  if ready=$(update_ready); then
    echo "Update ready: $ready (use it now: systemctl start tlonix-update-apply)"
  fi
  if [ -r "$update_state" ]; then echo "Updates:      $(updates_in_words)"; fi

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
# confirm <yes|no> [question] [what a "no" is answered with]. Asks, unless --yes;
# refuses when there is no terminal to ask on.
confirm() {
  local yes=$1 no="${3:-Nothing was changed.}" answer=""
  [ "$yes" = yes ] && return 0
  if [ ! -t 0 ]; then
    echo "tlonix: nothing was changed. Pass --yes to run this without asking." >&2
    exit 1
  fi
  printf '%s [y/N] ' "${2:-Run this?}"
  read -r answer || answer=""
  case "$answer" in
    y | Y | yes | YES | Yes) return 0 ;;
    *)
      echo "$no"
      exit 1
      ;;
  esac
}

show_cmd() {
  printf '  '
  printf '%q ' "$@"
  echo
}

# The machine has an updater already: that one is asked, so that there is one
# way to update and one place that says how it went.
update_by_service() {
  local yes=$1 unit=tlonix-update-now.service before went=no log="" ready
  echo "This gets the newest versions of NixOS and Tlonix and builds them, as the hourly"
  echo "look does. Nothing changes while it does. It can take a while and a lot of data."
  confirm "$yes"
  # One that is under way is followed, not started a second time.
  if [ "$(systemctl show -p ActiveState --value tlonix-update.service 2>/dev/null)" = activating ]; then
    unit=tlonix-update.service
    echo "The hourly look is at it already."
  fi
  before=$(state_of tried)
  # Ctrl+C ends the watching, not the work; and the watcher with it.
  trap '[ -z "$log" ] || kill "$log" 2>/dev/null; echo; echo "It goes on in the background: tlonix status"; exit 130' INT
  if have journalctl; then
    journalctl -f -n 0 -o cat -u "$unit" 2>/dev/null &
    log=$!
  fi
  if systemctl start "$unit"; then went=yes; fi
  if [ -n "$log" ]; then
    sleep 1
    kill "$log" 2>/dev/null || true
    wait "$log" 2>/dev/null || true
  fi
  trap - INT
  if [ "$went" = no ]; then
    # (The reason in the file is this one's only if the file is new.)
    die "it did not go through$([ "$(state_of tried)" = "$before" ] || echo ": $(why_in_words)"). Nothing changed. More: journalctl -u $unit"
  fi
  if ! ready=$(update_ready); then
    echo "Updates: $(updates_in_words)"
    return 0
  fi
  echo "Ready: $ready"
  jq -r '.changes // [] | .[:20][] | "  " + .' "$pending"
  echo "Use it now? Services restart under what is open. Otherwise the next start uses it."
  (confirm "$yes" "" "The next start uses it.") || return 0
  systemctl start tlonix-update-apply.service || die "it could not be used now; the next start uses it"
  echo "In use."
  restart_loki_if_idle
}

# After a switch the Loki agent still runs the version from login
# (X-RestartIfChanged=false): a restart ends the sessions that work in it.
# Restart it only when it reports no running task.
restart_loki_if_idle() {
  local tabs="${HOME}/.loki/open-tabs.json"
  have systemctl || return 0
  systemctl --user cat loki-agent.service >/dev/null 2>&1 || return 0
  systemctl --user is-active --quiet loki-agent.service || return 0
  if [ -s "$tabs" ] && jq -e 'map(select(.working == true)) | length > 0' "$tabs" >/dev/null 2>&1; then
    echo "Loki's agent is at work: it is not restarted. The new version is used at the next login."
    return 0
  fi
  if systemctl --user restart loki-agent.service; then
    echo "Loki's agent was idle and is restarted, so this update is the one it runs."
  else
    echo "Loki's agent was idle, but it did not restart: journalctl --user -u loki-agent"
  fi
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
  if [ -z "${TLONIX_FLAKE_DIR:-}${TLONIX_CONFIGURATION:-}" ] && have systemctl && systemctl cat tlonix-update-now.service >/dev/null 2>&1; then
    update_by_service "$yes"
    return
  fi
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
  restart_loki_if_idle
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

# ── colour ──────────────────────────────────────────────────────────────────
cmd_colour() {
  local a answer number
  for a in "$@"; do is_help "$a" && { help_colour; return 0; }; done
  [ $# -eq 0 ] || die "colour takes nothing (see: tlonix colour --help)"
  have busctl || die "this needs the desktop"
  # KWin's own picker: it answers "(u) 4293443706", the colour as one number.
  answer=$(busctl --user --timeout=300 call org.kde.KWin /ColorPicker org.kde.kwin.ColorPicker pick 2>/dev/null) || die "nothing was picked"
  number=${answer##* }
  [[ $number =~ ^[0-9]+$ ]] || die "nothing was picked"
  answer=$(printf '#%06x' $((number & 0xffffff)))
  echo "$answer"
  if busctl --user call org.kde.klipper /klipper org.kde.klipper.klipper setClipboardContents s "$answer" >/dev/null 2>&1; then
    [ -t 1 ] || notify "$answer" "This colour is copied." || true
  else
    echo "tlonix: the colour could not be copied" >&2
  fi
}

# ── code ────────────────────────────────────────────────────────────────────
# The helpers looked for, in this order: "command=package", from the list of
# apps Virgil offers (guide/apps.json, need "coding helper").
code_table="@helpers@"

code_helpers() {
  local h
  for h in $code_table; do echo "${h%%=*}"; done
}

# The package a helper's command is in.
code_package() {
  local h
  for h in $code_table; do [ "${h%%=*}" != "$1" ] || echo "${h#*=}"; done
}

code_choice="${XDG_CONFIG_HOME:-$HOME/.config}/tlonix/coding-helper"
code_default() {
  if [ -n "${TLONIX_CODE:-}" ]; then
    echo "$TLONIX_CODE"
  elif [ -r "$code_choice" ]; then
    head -n1 "$code_choice"
  fi
}

help_code() {
  cat <<HELP
Usage: tlonix code [helper] [-- arguments for it]
       tlonix code --here [--model NAME] [helper] [-- arguments for it]
       tlonix code --box [--here] [helper] [-- arguments for it]
       tlonix code --list
       tlonix code --default [helper | none]
       tlonix code --undo [--yes]

Starts your coding helper in the folder you are in, with the project's own
tools if the folder has them (tlonix env) and you allowed them. With no name
it is the one you chose with --default, or the first of these that is
installed:

$(code_helpers | paste -sd' ' | fold -s -w 72 | sed 's/^/  /')

Before it starts, the folder is kept as it is, with the files git ignores, in
~/.local/state/tlonix/before, which only you can read; the last twenty times
stay. Work from Loki keeps it too, before it starts and when it pauses.
--undo shows what has changed since, asks, and puts it back; again, and
it takes that back. (TLONIX_CODE_KEEP=0 keeps nothing.) Not kept, and left as it
is: what can be made again, such as node_modules, files over 20 MB, projects
inside this one, and folders over 1 GB.

Where a helper is already at work in this folder in another session of the
terminal, it offers to go to it.

--here starts it with a model on this computer instead of one online: no
account, no cost, and it works without a network. OpenCode, Codex and Claude
Code can. It takes the largest model you have that fits the computer's memory
and can work with files, gives it the memory such work needs, and offers to
download one if there is none. --model names one of yours (ollama list). Such
a model is weaker and slower than the best ones online: give it smaller tasks.

--box starts it in a box: it sees the project and the programs of the system,
and nothing else of yours, not your other folders, keys, passwords or browser.
It has a home folder of its own there and signs in once. It cannot send your
work to GitHub, as your keys are not there; you do that. The network stays
open, because it needs it to think. With --here the thinking is done on this
computer too. (Always: tlonix safety set locked. Something between: tlonix
safety.)

--list shows which are here, and which are at work. --default says which one
opens, or sets it; none goes back to the first that is here. It is your own
choice, kept in ~/.config/tlonix/coding-helper, and TLONIX_CODE in the
environment wins.

None of them is installed without your yes: tlonix virgil install codex
HELP
}

not_here() {
  local package
  package=$(code_package "$1")
  if [ -n "$package" ]; then
    die "'$1' is not installed. Get it: tlonix virgil install $package"
  fi
  die "'$1' is not installed (see: tlonix code --list)"
}

code_set_default() {
  local now
  case "${1:-}" in
    "")
      now=$(code_default)
      echo "${now:-none: the first that is installed}"
      ;;
    none)
      rm -f "$code_choice"
      echo "tlonix code opens the first helper that is installed."
      ;;
    *)
      have "$1" || not_here "$1"
      { mkdir -p "$(dirname "$code_choice")" && echo "$1" >"$code_choice"; } 2>/dev/null ||
        die "your choice could not be written to $code_choice"
      echo "tlonix code opens $1 from now on. (Back: tlonix code --default none)"
      ;;
  esac
}

# Goes to the one at work here already, or keeps the folder and starts one.
# Starts it with the project's tools, when the folder has them, the person
# allowed them, and this shell has not brought them already. The first time
# they are downloaded, which can take minutes: what direnv and Nix say is seen.
code_box=() # what a helper is started through, if anything
code_start() {
  local helper=$1
  if have tlonix-agents; then
    if [ $# -eq 1 ] && [ ${#code_box[@]} -eq 0 ] && agents code-back -- "$PWD" "$helper"; then exit 0; fi
    # (Never in the way, but Ctrl+C is meant.)
    agents code-before -- "$PWD" || [ $? -ne 130 ] || exit 130
  fi
  if [ -z "${DIRENV_DIR:-}" ]; then
    case "$(folder_tools)" in
      allowed)
        if direnv exec . true >&2; then
          DIRENV_LOG_FORMAT="" exec direnv exec . "${code_box[@]}" "$@"
        fi
        echo "tlonix: this folder's own tools did not load; $1 starts without them." >&2
        ;;
      waiting) echo "tlonix: this folder has tools of its own, which wait for your yes: direnv allow" >&2 ;;
    esac
  fi
  exec "${code_box[@]}" "$@"
}

# With a model on this computer: what tlonix-agents says the helper needs for it, and off it goes.
code_here() {
  local helper=$1 model=$2 h out line rest=""
  local -a args=()
  shift 2
  if [ -z "$helper" ]; then
    helper=$(code_default)
    case "$helper" in opencode | codex | claude) have "$helper" || helper="" ;; *) helper="" ;; esac
    for h in opencode codex claude; do [ -n "$helper" ] || ! have "$h" || helper=$h; done
    [ -n "$helper" ] || die "no helper that can work with a model here is installed. OpenCode needs no account: tlonix virgil install opencode"
  fi
  have "$helper" || not_here "$helper"
  have tlonix-agents || die "tlonix-agents is not here"
  out=$(agents code-here -- "$helper" "$model") || exit $?
  while IFS= read -r line; do
    if [ -n "$rest" ]; then args+=("$line"); elif [ "$line" = "--" ]; then rest=1; else export "${line?}"; fi
  done <<<"$out"
  code_start "$helper" "${args[@]}" "$@"
}
cmd_code() {
  local want="" h chosen here="" model="" box="${TLONIX_CODE_BOX:-}" level
  while [ $# -gt 0 ]; do
    case "$1" in
      --list)
        chosen=$(code_default)
        for h in $(code_helpers); do
          if ! have "$h"; then
            printf '  -      %-9s tlonix virgil install %s\n' "$h" "$(code_package "$h")"
          elif [ "$h" = "$chosen" ]; then
            printf '  here   %-9s opens with tlonix code\n' "$h"
          else
            printf '  here   %s\n' "$h"
          fi
        done
        if have tlonix-agents; then
          echo "At work:"
          agents agents running
        fi
        return 0
        ;;
      --default)
        [ $# -le 2 ] || die "code --default takes one helper"
        code_set_default "${2:-}"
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
      --here) here=1; shift ;;
      --box) box=1; shift ;;
      --model) model=${2:-}; [ -n "$model" ] || die "code --model needs the name of a model (ollama list)"; shift 2 ;;
      --) shift; break ;;
      -*) if is_help "$1"; then help_code; return 0; fi; die "code: unknown option '$1'" ;;
      *) [ -z "$want" ] || die "code takes one helper (arguments for it come after --)"; want=$1; shift ;;
    esac
  done
  code_box=()
  if have tlonix-agents; then
    # (A choice that cannot be read starts nothing: it says why.)
    level=$(agents safety-level) || exit 1
    case "$level" in
      protected) code_box=(tlonix-agents safety-start -- code) ;;
      locked) box=1 ;;
    esac
  fi
  if [ -n "$box" ] && [ "$box" != 0 ]; then
    have tlonix-agents || die "tlonix-agents is not here"
    TLONIX_BOX_OUTSIDE=$(agents code-box-outside)
    export TLONIX_BOX_OUTSIDE
    code_box=(tlonix-agents code-box -- "$PWD")
  fi
  if [ -n "$here" ]; then
    code_here "$want" "$model" "$@"
    return
  fi
  [ -z "$model" ] || die "code --model is for a model on this computer: tlonix code --here --model $model"
  want=${want:-$(code_default)}
  if [ -n "$want" ]; then
    have "$want" || not_here "$want"
    code_start "$want" "$@"
  fi
  for h in $(code_helpers); do
    if have "$h"; then code_start "$h" "$@"; fi
  done
  die "no coding helper is installed. Get one: tlonix virgil install claude-code   (all of them: tlonix code --list). Then: tlonix code"
}

# include env.sh
# include git.sh
# include try.sh
# include backup.sh
# ── shell ───────────────────────────────────────────────────────────────────
help_shell() {
  cat <<'HELP'
Usage: tlonix shell [plain | comfort | status]
       tlonix shell colours [desktop | dark]

In a terminal Tlonix adds a few things to the shell: Ctrl+R searches
everything you typed, Alt+C and z go to a folder by a few letters, and the
prompt shows the folder, the branch and what is not saved.

  plain     new terminals have none of it: the shell as it comes
  comfort   new terminals have it again
  status    which of the two it is (the default)

  colours desktop   terminals are light while the desktop is light, and dark
                    while it is dark, also the ones that are open
  colours dark      terminals are always dark, as they come
  colours           which of the two it is

It is your own choice, kept in ~/.config/tlonix/plain-shell and
~/.config/tlonixrc; nobody else's terminal changes, and a settings file you
wrote for your terminal stays in charge. One terminal only: TLONIX_PLAIN=1 bash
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
    colours | colors)
      case "${2:-}" in
        "" | desktop | dark) ;;
        *) die "shell colours: desktop or dark" ;;
      esac
      have tlonix-colours || die "tlonix-colours is not here: the Tlonix look is not installed (tlonix.look.enable)"
      if [ -z "${2:-}" ]; then tlonix-colours terminal; return; fi
      tlonix-colours terminal "$2" >/dev/null || die "the choice could not be written"
      if [ "$2" = desktop ]; then
        echo "Terminals are light and dark with the desktop from now on. (Back: tlonix shell colours dark)"
      else
        echo "Terminals are always dark from now on. (Back: tlonix shell colours desktop)"
      fi
      ;;
    *)
      if is_help "$1"; then help_shell; return 0; fi
      die "shell: plain, comfort, status or colours"
      ;;
  esac
}

# ── doctor ──────────────────────────────────────────────────────────────────
fails=0
doctor_form=text # text, json, or report (a file: only what was found, no advice)
found() { # found <ok|warn|fail> <text>
  if [ "$doctor_form" = json ]; then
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

# /boot is small on purpose, and holds one kernel and one start image for each
# version in the start menu: what counts is how many more fit.
doctor_boot() {
  local dir="${TLONIX_BOOT:-/boot}" free one fit
  [ -d "$dir" ] || return 0
  free=$(df -Pk "$dir" 2>/dev/null | awk 'NR == 2 { print $4 }')
  one=$(stat -Lc %s "$current/kernel" "$current/initrd" 2>/dev/null | awk '{ s += $1 } END { print int(s / 1024) }')
  [ -n "$free" ] && [ "${one:-0}" -gt 0 ] || return 0
  fit=$((free / one))
  if [ "$fit" -ge 2 ]; then
    ok "$dir has room for $([ "$fit" -gt 20 ] && echo "many more versions" || echo "$fit more versions") ($((free / 1024)) MiB free)"
  else
    warn "$dir has room for $([ "$fit" = 0 ] && echo "no new version" || echo "one new version only") ($((free / 1024)) MiB free): fewer in the start menu make room (boot.loader.systemd-boot.configurationLimit)"
  fi
}

doctor_updates() {
  local days
  if [ ! -r "$update_state" ]; then
    ok "automatic updates are on; they have not looked yet"
    return 0
  fi
  case "$(state_of result)" in
    ok) ok "automatic updates: $(updates_in_words)" ;;
    waiting)
      days=$(days_of_trouble) || days=0
      if [ "$days" -ge 7 ]; then warn "automatic updates: $(updates_in_words)"; else ok "automatic updates: $(updates_in_words)"; fi
      ;;
    *) warn "automatic updates: $(updates_in_words). Nothing changed. (journalctl -u tlonix-update; again now: tlonix update)" ;;
  esac
}

# ── the graphics card ───────────────────────────────────────────────────────
# Which of NVIDIA's drivers a card needs, by its number on the PCI bus. The
# families have ranges of their own: Maxwell, Pascal and Volta (GTX 750, 900,
# 10, Titan V) end where Turing (RTX 20, GTX 16) begins. distro/tests/cli.sh
# holds this against the public list of every card.
nvidia_kind() {
  local id=$((16#${1#0x}))
  if [ "$id" -ge $((16#1e00)) ]; then echo current
  elif [ "$id" -ge $((16#1340)) ]; then echo older
  else echo none; fi
}

# "GeForce RTX 3060", from the list of names; else the number.
card_name() {
  local maker=${1#0x} id=${2#0x} name=""
  if [ -r "${TLONIX_PCI_IDS:-}" ]; then
    name=$(awk -v m="$maker" -v d="$id" '
      /^[0-9a-f]/ { in_maker = ($1 == m) }
      in_maker && /^\t[0-9a-f]/ && $1 == d { sub(/^\t[0-9a-f]+ +/, ""); print; exit }' "$TLONIX_PCI_IDS")
    # "AD107M [GeForce RTX 4060 Max-Q / Mobile]": the name on the box is in the brackets.
    case "$name" in *\[*\]*) name=${name#*\[} name=${name%\]*} ;; esac
  fi
  echo "${name:-number $id}"
}

doctor_graphics() {
  local d maker id driver name kind wanted="" cards=0 others=0 nvidia=0
  for d in "$pci"/*; do
    # 0x03…: a display. (A card's sound and its USB port are other devices.)
    case "$(cat "$d/class" 2>/dev/null)" in 0x03*) ;; *) continue ;; esac
    maker=$(cat "$d/vendor") id=$(cat "$d/device")
    driver=""
    [ ! -e "$d/driver" ] || driver=$(basename "$(readlink "$d/driver")")
    cards=$((cards + 1))
    case "$maker" in
      0x8086) name="Intel $(card_name "$maker" "$id")" ;;
      0x1002) name="AMD $(card_name "$maker" "$id")" ;;
      0x10de) name="NVIDIA $(card_name "$maker" "$id")" nvidia=$((nvidia + 1)) ;;
      *) name="$(card_name "$maker" "$id")" ;;
    esac
    [ "$maker" = 0x10de ] || others=$((others + 1))
    kind=none
    [ "$maker" != 0x10de ] || kind=$(nvidia_kind "$id")
    if [ "$driver" = nvidia ]; then
      ok "graphics: $name, with NVIDIA's own driver"
    elif [ -z "$driver" ]; then
      warn "graphics: $name, and no driver took it"
      [ "$kind" = none ] || wanted=$kind
    else
      ok "graphics: $name, with the free driver $driver"
      [ "$kind" = none ] || wanted=$kind
    fi
  done
  # (With --json and --report only what was found, not the advice.)
  [ -n "$wanted" ] && [ "$doctor_form" = text ] || return 0
  if [ "$nvidia" -gt 0 ] && [ "$others" -gt 0 ]; then
    echo "        This computer has two graphics chips. Tlonix does not set NVIDIA's driver up"
    echo "        for that yet; NixOS can, with hardware.nvidia.prime."
    return 0
  fi
  local names='"nvidia-x11" "nvidia-settings"'
  [ "$wanted" = current ] || names="$names \"nvidia-kernel-modules\""
  cat <<LINES
        NVIDIA's own driver is quicker, and local models use the card with it. It is
        not free software: these lines in $flake_dir/flake.nix, beside
        tlonix.enable, accept its licence and choose the one for this card:
          tlonix.graphics.nvidia = "$wanted";
          nixpkgs.config.allowUnfreePackages = [ $names ];
        Then: sudo nixos-rebuild boot --flake $flake_dir#$host, and restart. If the
        screen stays black, pick the version before in the start menu.
LINES
}

# include hardware.sh
# For whoever builds. What is not here is not mentioned, and only a thing that
# was switched on or chosen can be a warning.
doctor_builders() {
  local name email helper dev sock names h
  local devices="${TLONIX_DEV:-/dev}"
  if have git; then
    name=$(git config --global user.name 2>/dev/null || true)
    email=$(git config --global user.email 2>/dev/null || true)
    if [ -n "$name" ] && [ -n "$email" ]; then
      ok "git saves your changes as $name <$email>"
    else
      ok "git is here; before the first change you save, tell it your name: tlonix git"
    fi
  fi

  if foreign_programs; then ok "programs made for other Linuxes can start"; fi

  helper=$(code_default)
  if [ -n "$helper" ]; then
    if have "$helper"; then ok "tlonix code opens $helper"; else warn "tlonix code should open $helper, which is not installed (tlonix code --list)"; fi
  else
    for h in $(code_helpers); do
      have "$h" || continue
      ok "tlonix code opens $h"
      break
    done
  fi

  case "$(folder_tools)" in
    allowed) ok "this folder has its own tools, and you allowed them (.envrc)" ;;
    waiting) ok "this folder has its own tools; they wait for your yes: direnv allow" ;;
  esac

  for dev in "$devices"/ttyUSB[0-9]* "$devices"/ttyACM[0-9]*; do
    [ -e "$dev" ] || continue
    if [ -r "$dev" ] && [ -w "$dev" ]; then ok "the board at $dev is yours to use"; else warn "the board at $dev is not yours to use (unplug it and plug it in again; then: ls -l $dev)"; fi
  done

  sock="${TLONIX_DOCKER_SOCKET:-/run/docker.sock}"
  if have docker && [ -S "$sock" ]; then
    if [ -w "$sock" ]; then ok "containers: Docker runs, and is yours to use"; else warn "containers: Docker runs, but not for you (your user is not in the group docker)"; fi
  fi

  if have ollama && have systemctl && systemctl cat ollama.service >/dev/null 2>&1; then
    if systemctl is-active -q ollama.service 2>/dev/null; then ok "the local model's engine runs (ollama)"; else warn "the local model's engine is not running (systemctl status ollama)"; fi
  fi

  if [ -r "$flake_dir/tlonix.json" ]; then
    names=$(jq -r '(.unfree // []) | join(", ")' "$flake_dir/tlonix.json" 2>/dev/null || true)
    [ -z "$names" ] || ok "closed programs you agreed to: $names"
  fi
}

cmd_doctor() {
  local a
  for a in "$@"; do is_help "$a" && { help_doctor; return 0; }; done
  if [ "$*" = --json ]; then
    doctor_form=json
    local code=0
    doctor_checks | jq -s '{checks: ., failed: (map(select(.is == "fail")) | length)}' || code=1
    return $code
  fi
  if [ "${1:-}" = --report ] && [ $# -le 2 ]; then
    doctor_report "${2:-}"
    return 0
  fi
  [ $# -eq 0 ] || die "doctor takes --json or --report (see: tlonix doctor --help)"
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
      ok "the next start uses another version: $(readlink -f "$profile")"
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

  # (Asked only where there is a session to ask in.)
  if have systemctl && names=$(systemctl --user --failed --no-legend --plain 2>/dev/null) && [ -n "$names" ]; then
    names=$(awk '{ print $1 }' <<<"$names" | tr '\n' ' ')
    warn "of your own services these failed: ${names}(systemctl --user --failed)"
  fi

  local g
  if [ -d /nix/store ] && g=$(free_gib /nix/store) && [ -n "$g" ]; then
    if awk -v g="$g" 'BEGIN { exit !(g < 1) }'; then
      bad "/nix/store has only $g GiB free (nix store gc)"
    elif awk -v g="$g" 'BEGIN { exit !(g < 5) }'; then
      warn "/nix/store has $g GiB free"
    else
      ok "/nix/store has $g GiB free"
    fi
  fi
  doctor_boot

  if have systemctl && systemctl cat tlonix-update.timer >/dev/null 2>&1; then
    if systemctl is-enabled -q tlonix-update.timer 2>/dev/null; then
      doctor_updates
    else
      warn "automatic updates are off (tlonix-update.timer is not enabled)"
    fi
  fi
  if [ -r "$missing_apps" ]; then
    warn "left out, because NixOS has no app of that name any more: $(jq -r 'join(", ")' "$missing_apps" 2>/dev/null)"
  fi

  doctor_graphics
  if have podman; then
    if grep -qs "^$(id -un):" /etc/subuid; then
      ok "containers run without root (podman$(! have docker || echo ", also as docker"))"
    else
      warn "containers: $(id -un) has no numbers of their own for them in /etc/subuid (users.users.<name>.autoSubUidGidRange)"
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

  doctor_builders
  doctor_backup

  [ "$doctor_form" = json ] || echo "This computer:"
  doctor_computer

  [ "$fails" -eq 0 ]
}

# What Tab offers (completion.bash asks for it).
cmd_names() {
  case "${1:-}" in
    worlds) world_ids ;;
    helpers) code_helpers ;;
    kinds) jq -r '.kinds | keys[]' "$kinds_file" ;;
  esac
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
    colour | color) cmd_colour "$@" ;;
    new) cmd_new "$@" ;;
    env) cmd_env "$@" ;;
    git) cmd_git "$@" ;;
    backup) cmd_backup "$@" ;;
    code) cmd_code "$@" ;;
    try) cmd_try "$@" ;;
    settings | programs | keys | playing | ports | safety | ask | explain | agents | mcp | account | setup | web)
      if is_help "${1:-}"; then "help_$command"; else agents "$command" "$@"; fi
      ;;
    shell) cmd_shell "$@" ;;
    doctor) cmd_doctor "$@" ;;
    _notice) cmd_notice "$@" ;; # (run by tlonix-update-notice.timer)
    __report) report_json ;;
    __names) cmd_names "$@" ;;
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
          colour | color) help_colour ;;
          new) help_new ;;
          env) help_env ;;
          git) help_git ;;
          backup) help_backup ;;
          code) help_code ;;
          try) help_try ;;
          settings | programs | keys | playing | ports | safety | ask | explain | agents | mcp | account | setup | web) "help_$1" ;;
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
