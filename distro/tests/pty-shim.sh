# tlonix-pty: transparent abduco socket session for vanilla terminals.
#
#   pty=<tlonix-pty pkg> bash distro/tests/pty-shim.sh
set -uo pipefail
unset TLONIX_PLAIN TLONIX_NO_PTY_SHIM TLONIX_PTY_SESSION TLONIX_PTY_SOCKET ZELLIJ TMUX
export HOME=$(mktemp -d) XDG_STATE_HOME="$HOME/.local/state" TERM=xterm-256color
bad=0
check() { if "${@:2}"; then echo "  ok    $1"; else echo "  FAIL  $1"; bad=1; fi; }

check "list on empty state succeeds cleanly" bash -c 'test -z "$("'"$pty"'/bin/tlonix-pty" list)"'
check "attach rejects path traversal names" bash -c '! "'"$pty"'/bin/tlonix-pty" attach ../evil 2>/dev/null'
check "TLONIX_PLAIN=1 bypasses wrapper cleanly" bash -c '
  out=$(TLONIX_PLAIN=1 SHELL=/bin/sh "'"$pty"'/bin/tlonix-pty" alacritty <<<"echo PLAIN:\${TLONIX_PTY_SESSION:-none}")
  grep -q "PLAIN:none" <<<"$out"
'
check "wrapper creates 0700 socket dir and exports TLONIX_PTY_SESSION" bash -c '
  marker="$HOME/env.out"
  cat >"$HOME/fake-shell.sh" <<"SH"
#!/bin/sh
printf "SESSION=%s\nSOCKET=%s\n" "${TLONIX_PTY_SESSION:-}" "${TLONIX_PTY_SOCKET:-}" >"$HOME/env.out"
SH
  chmod +x "$HOME/fake-shell.sh"
  timeout 5 script -qec "SHELL=$HOME/fake-shell.sh $pty/bin/tlonix-pty alacritty" /dev/null </dev/null >/dev/null 2>&1 || true
  test -s "$marker" &&
    grep -q "^SESSION=tlonix-alacritty-" "$marker" &&
    grep -q "^SOCKET=$XDG_STATE_HOME/tlonix/pty/tlonix-alacritty-.*\.sock$" "$marker" &&
    test "$(stat -c %a "$XDG_STATE_HOME/tlonix/pty")" = "700"
'
rm -rf "$HOME"
exit $bad
