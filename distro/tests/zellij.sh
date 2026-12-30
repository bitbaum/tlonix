# zellij looks like Tlonix at every start, not only at the first, and a
# settings file somebody wrote is left in charge.
#
#   zellij=<ours> plain=<nixpkgs'> settings=<the file ours reads> bash distro/tests/zellij.sh
set -uo pipefail
unset ZELLIJ ZELLIJ_CONFIG_FILE ZELLIJ_CONFIG_DIR XDG_CONFIG_HOME XDG_DATA_HOME
export HOME=$(mktemp -d) XDG_RUNTIME_DIR=$(mktemp -d) SHELL=$(command -v bash) TERM=xterm-256color
own=$HOME/.config/zellij/config.kdl
bad=0
check() { if "${@:2}"; then echo "  ok    $1"; else echo "  FAIL  $1"; bad=1; fi; }
# A real start on a line that can draw, left after some seconds.
start() { timeout 5 script -qec "stty rows 30 cols 100; $1 attach --create here" /dev/null </dev/null >/dev/null 2>&1; "$1" delete-session --force here >/dev/null 2>&1; }
reads() { "$zellij/bin/zellij" setup --check 2>/dev/null | sed 's/\x1b\[[0-9;]*m//g' | grep -F 'CONFIG FILE' | grep -qF "$1"; }

start "$zellij/bin/zellij"
check "after one start there is no settings file in the home folder" test ! -e "$own"
check "Tlonix's settings are read" reads "$settings"
check "its question about the desktop's terminal is answered" grep -q SetupNeverShow "$HOME/.local/share/zellij/desktop_integration.json"

start "$plain/bin/zellij"
check "zellij by itself writes one (if not, this package can go)" test -s "$own"
check "the one it wrote, and nobody touched, does not count" reads "$settings"

echo 'theme "nord"' >"$own"
check "one that somebody wrote does" reads "$own"
exit $bad
