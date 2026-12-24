# What Tlonix adds to the shell in a terminal, tried in a real interactive
# bash with a home of its own: each thing is there, a person's own settings
# win, and plain means none of it.
#
#   shell=<the tlonix-shell package> bash distro/tests/shell.sh
set -uo pipefail
rc="$shell/share/tlonix/shell.bash"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME="$work/home"
mkdir -p "$HOME"
unset XDG_CONFIG_HOME STARSHIP_CONFIG TLONIX_PLAIN TLONIX_SHELL_LOADED FZF_DEFAULT_OPTS
failures=0
pass() { echo "ok    $*"; }
fail() {
  echo "FAIL  $*"
  failures=$((failures + 1))
}
# in_shell <commands>: an interactive bash that read Tlonix's file, as
# /etc/bashrc does, and then the person's ~/.bashrc.
in_shell() {
  printf '. %s\n[ -r ~/.bashrc ] && . ~/.bashrc\n' "$rc" >"$work/rc"
  TERM="${term:-xterm-256color}" script -qec "bash --noprofile --rcfile $work/rc -i -c '$1'" /dev/null </dev/null 2>&1 | tr -d '\r'
}
has() { # has <description> <text> <commands>
  local out
  out=$(in_shell "$3")
  if grep -qF -- "$2" <<<"$out"; then pass "$1"; else
    fail "$1"
    sed 's/^/      | /' <<<"$out"
  fi
}
lacks() {
  local out
  out=$(in_shell "$3")
  if grep -qF -- "$2" <<<"$out"; then
    fail "$1"
    sed 's/^/      | /' <<<"$out"
  else pass "$1"; fi
}

has "Ctrl+R searches what was typed" 'fzf' 'bind -X | grep -F "\\C-r"'
has "Alt+C goes to a folder below" 'fzf' 'bind -S | grep -F "\\ec" ; bind -X | grep -F "\\ec"; bind -p | grep -F "\"\\ec\""'
has "z is there" 'function' 'type -t z'
has "the prompt is Tlonix's" "$shell/share/tlonix/starship.toml" 'echo $STARSHIP_CONFIG; echo $PROMPT_COMMAND'
has "the prompt is drawn by starship" 'starship' 'echo "${PROMPT_COMMAND[*]}"; declare -f | grep -m1 starship'
has "what was typed is kept, with its time" '100000 %F' 'echo $HISTSIZE $HISTTIMEFORMAT; shopt -q histappend && echo appended'
has "what was typed is added, not written over" 'appended' 'shopt -q histappend && echo appended'

# What fzf and zoxide write for the shell calls them by name, so typing into
# it is the only proof: a folder visited is found again, and nothing is missing.
mkdir -p "$HOME/work/deep/thing"
printf '. %s\n' "$rc" >"$work/rc"
out=$(printf '%s\n' 'cd ~/work/deep/thing' 'cd /' 'z thing' 'echo "now in $PWD"' 'type -P fzf zoxide' 'exit' |
  TERM=xterm-256color script -qec "bash --noprofile --rcfile $work/rc -i" /dev/null 2>&1 | tr -d '\r')
if grep -q "now in $HOME/work/deep/thing" <<<"$out" && ! grep -q "not found\|is not on this computer" <<<"$out" &&
  grep -q "$shell/bin/fzf$" <<<"$out" && grep -q "$shell/bin/zoxide$" <<<"$out"; then pass "z goes back to a folder visited, and fzf is there for Ctrl+R"; else
  fail "z and fzf, typed"
  sed 's/^/      | /' <<<"$out"
fi

# A command that is not here: where to get it, and the usual exit code.
# (cmake and not make: the room this is built in has make.)
has "a missing command names its package" 'nix shell nixpkgs#cmake' 'cmake; true'
has "and how to keep it" 'tlonix virgil install cmake' 'cmake; true'
has "and ends as it always did" 'code=127' 'cmake; echo code=$?'
lacks "a closed program is not offered for once" 'nix shell' 'claude; true'
has "but can be asked for" 'tlonix virgil install claude-code' 'claude; true'
has "an unknown one goes to Virgil" 'tlonix virgil install nosuchthing' 'nosuchthing; true'
lacks "an unknown one is not said to be a package" 'nix shell' 'nosuchthing; true'

# The prompt itself: it draws, with the folder, and without an error.
mkdir -p "$HOME/work/thing"
out=$(cd "$HOME/work/thing" && STARSHIP_CONFIG="$shell/share/tlonix/starship.toml" "$(sed -n 's/^eval "\$(\(.*starship\) init bash)"$/\1/p' "$rc")" prompt 2>&1)
if grep -q "thing" <<<"$out" && ! grep -qi "error\|warn" <<<"$out"; then pass "the prompt names the folder and has no complaint"; else
  fail "the prompt"
  sed 's/^/      | /' <<<"$out"
fi

# A person's own prompt file is theirs.
mkdir -p "$HOME/.config"
echo 'format = "mine> "' >"$HOME/.config/starship.toml"
lacks "a person's own starship.toml is used, not ours" "$shell/share" 'echo "config=$STARSHIP_CONFIG"'
rm "$HOME/.config/starship.toml"

# What ~/.bashrc says comes after, and wins.
echo 'HISTSIZE=7' >"$HOME/.bashrc"
has "a person's ~/.bashrc wins" 'size=7' 'echo size=$HISTSIZE'
rm "$HOME/.bashrc"

# Plain: none of it, by the mark or for one terminal.
mkdir -p "$HOME/.config/tlonix"
: >"$HOME/.config/tlonix/plain-shell"
lacks "plain: no z" 'function' 'type -t z'
lacks "plain: no prompt of ours" 'starship' 'echo "${PROMPT_COMMAND[*]}" $STARSHIP_CONFIG'
has "plain: a missing command gets bash's own words" 'command not found' 'nosuchthing; true'
lacks "plain: nothing of ours on PATH" "$shell/bin" 'echo $PATH'
lacks "plain: Ctrl+R is bash's own" 'fzf' 'bind -X'
rm "$HOME/.config/tlonix/plain-shell"
lacks "TLONIX_PLAIN=1: none of it in this terminal" 'function' 'TLONIX_PLAIN=1 bash --noprofile --rcfile '"$work"'/rc -i -c "type -t z"'

# A terminal that cannot draw gets the history and nothing that paints.
term=dumb
lacks "a dumb terminal: nothing that paints" 'starship' 'echo "${PROMPT_COMMAND[*]}"'
has "a dumb terminal: the history all the same" '100000' 'echo $HISTSIZE'
unset term

# Not read twice (a shell inside a shell), and silent.
out=$(in_shell 'true')
if [ -z "$out" ]; then pass "it says nothing when a terminal opens"; else
  fail "it wrote something at the start"
  sed 's/^/      | /' <<<"$out"
fi

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
