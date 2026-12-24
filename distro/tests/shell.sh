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
has "the prompt is Tlonix's" "$shell/share/tlonix/starship-3.toml" 'echo $STARSHIP_CONFIG; echo $PROMPT_COMMAND'
term=xterm-kitty
has "in a terminal Tlonix brings, its accent is the desktop's" "$shell/share/tlonix/starship-179.toml" 'echo $STARSHIP_CONFIG'
has "and fzf's" 'pointer:179' 'echo $FZF_DEFAULT_OPTS'
unset term
has "in another it is that terminal's yellow" 'pointer:3,' 'echo $FZF_DEFAULT_OPTS'
lacks "nor a name an older fzf would refuse" 'bright' 'echo $FZF_DEFAULT_OPTS'
lacks "no colour is fixed that a light ground would swallow" '#' 'echo $FZF_DEFAULT_OPTS'
if grep -h "^[^#]*[\"(]#[0-9a-f]\{6\}" "$shell"/share/tlonix/starship-*.toml; then fail "the prompt has a fixed colour"; else pass "nor in the prompt"; fi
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

# tlonix explain gets the last command that failed, how it ended and where; from
# the shell's memory, so nothing is on the disk and no other program sees it.
mkdir -p "$work/bin"
cat >"$work/bin/tlonix" <<'STUB'
#!/bin/sh
echo "tlonix $*: [${TLONIX_FAILED_COMMAND-none}] [${TLONIX_FAILED_CODE-none}] [${TLONIX_FAILED_FOLDER-none}]"
STUB
chmod +x "$work/bin/tlonix"
typed() { # typed <TERM> <lines to type>...
  local term=$1
  shift
  printf '%s\n' "$@" exit | PATH="$work/bin:$PATH" TERM=$term script -qec "bash --noprofile --rcfile $work/rc -i" /dev/null 2>&1 | tr -d '\r'
}
fails="sh -c 'exit 7' made up"
for t in xterm-256color dumb; do
  out=$(typed $t "cd $HOME/work" "$fails" 'true' 'cd /' 'tlonix explain' 'tlonix status' 'echo told $(env | grep -c ^TLONIX_FAILED)')
  if grep -qF "tlonix explain: [$fails] [7] [$HOME/work]" <<<"$out"; then pass "explain is told the command that failed, its end and its folder ($t)"; else
    fail "explain ($t)"
    sed 's/^/      | /' <<<"$out"
  fi
  if grep -qF "tlonix status: [none] [none] [none]" <<<"$out" && grep -q "told 0$" <<<"$out"; then pass "and nothing else is told ($t)"; else
    fail "another command was told"
    sed 's/^/      | /' <<<"$out"
  fi
done
out=$(typed dumb 'sh -c "exit 130"' 'tlonix explain')
if grep -qF "tlonix explain: [none]" <<<"$out"; then pass "Ctrl+C is not a failure"; else fail "Ctrl+C: $out"; fi
# Run again, it is the same failure; typed after a space, it is in no history,
# and the command before it is not taken for the one that failed.
out=$(typed dumb "cd $HOME" 'sh -c "exit $(test -e again && echo 5; touch again)"' 'sleep 1.1' 'cd /' "cd $HOME" 'sleep 1.1' 'sh -c "exit $(test -e again && echo 5; touch again)"' 'tlonix explain')
if grep -qF "] [5] [$HOME]" <<<"$out"; then pass "the same command run again is known"; else fail "run again: $out"; fi
out=$(typed dumb 'echo fine' ' sh -c "exit 9"' 'tlonix explain')
if grep -qF "tlonix explain: [none]" <<<"$out"; then pass "a hidden command stays hidden, and blames no other"; else fail "hidden: $out"; fi
if grep -rqF "exit 7" "$HOME" --exclude=.bash_history; then fail "the failed command was written down"; else pass "nothing is written down for it"; fi

# The prompt itself: it draws, with the folder, and without an error.
mkdir -p "$HOME/work/thing"
out=$(cd "$HOME/work/thing" && STARSHIP_CONFIG="$shell/share/tlonix/starship-179.toml" "$(sed -n 's/^eval "\$(\(.*starship\) init bash)"$/\1/p' "$rc")" prompt 2>&1)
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
