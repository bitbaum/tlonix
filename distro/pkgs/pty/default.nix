# tlonix-pty: transparent, zero-chrome socket PTY session for vanilla terminals
# (Alacritty, WezTerm) so Loki Desktop and mobile can live-attach to any running
# terminal without forcing Zellij UI or keybindings.
#
# - `tlonix-pty [label]`     start the user's shell behind an owner-only (0700)
#                            abduco socket, exporting TLONIX_PTY_SESSION and
#                            TLONIX_PTY_SOCKET for Loki's process census.
# - `tlonix-pty list`        print active session socket names.
# - `tlonix-pty attach NAME` attach to an active session without killing it on detach.
#
# Opt-out: set TLONIX_PLAIN=1 or TLONIX_NO_PTY_SHIM=1 to exec the bare shell directly.
{
  lib,
  writeShellApplication,
  abduco,
  coreutils,
}:

writeShellApplication {
  name = "tlonix-pty";
  runtimeInputs = [
    abduco
    coreutils
  ];
  text = ''
    state_dir="''${XDG_STATE_HOME:-$HOME/.local/state}/tlonix/pty"

    case "''${1:-}" in
      list)
        if [ ! -d "$state_dir" ]; then
          exit 0
        fi
        for sock in "$state_dir"/*.sock; do
          [ -S "$sock" ] || continue
          name=$(basename "$sock" .sock)
          printf '%s\n' "$name"
        done
        exit 0
        ;;
      attach)
        name="''${2:-}"
        if [ -z "$name" ] || ! [[ "$name" =~ ^[A-Za-z0-9._-]+$ ]]; then
          printf 'tlonix-pty: invalid session name\n' >&2
          exit 2
        fi
        sock="$state_dir/$name.sock"
        if [ ! -S "$sock" ]; then
          printf 'tlonix-pty: session %s is not running\n' "$name" >&2
          exit 1
        fi
        exec abduco -a "$sock"
        ;;
    esac

    shell_bin="''${SHELL:-/bin/sh}"
    if [ "''${TLONIX_PLAIN:-}" = "1" ] || [ "''${TLONIX_NO_PTY_SHIM:-}" = "1" ] || [ -n "''${TLONIX_PTY_SESSION:-}" ] || [ -n "''${ZELLIJ:-}" ] || [ -n "''${TMUX:-}" ]; then
      exec "$shell_bin"
    fi

    label="''${1:-shell}"
    if ! [[ "$label" =~ ^[A-Za-z0-9._-]+$ ]]; then
      label="shell"
    fi

    mkdir -p "$state_dir"
    chmod 700 "$state_dir"

    session="tlonix-$label-$$"
    sock="$state_dir/$session.sock"
    export TLONIX_PTY_SESSION="$session"
    export TLONIX_PTY_SOCKET="$sock"
    exec abduco -c "$sock" "$shell_bin"
  '';
  meta = {
    description = "Transparent zero-chrome PTY socket wrapper for Tlonix terminals";
    mainProgram = "tlonix-pty";
    platforms = lib.platforms.linux;
  };
}
