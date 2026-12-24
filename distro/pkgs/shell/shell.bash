# Tlonix in the terminal: what a builder reaches for, already there.
#
#   Ctrl+R   search everything you ever typed
#   Alt+C    go to a folder below this one, by a few letters
#   Ctrl+T   put a file's path on the line
#   z name   go to a folder you were in before, from anywhere
#   a prompt that shows the folder, the branch and what is not saved yet
#   a project's own tools appear when you enter its folder (direnv)
#   a command that is not here says where to get it
#   tlonix explain: why the last command failed, when you ask
#
# It adds; it takes nothing away, and what your own ~/.bashrc says wins,
# because that is read after this. For a terminal with none of it:
#
#   tlonix shell plain       (and `tlonix shell comfort` to have it back)

case $- in *i*) ;; *) return 0 ;; esac
[ -z "${TLONIX_SHELL_LOADED:-}" ] || return 0
[ -z "${TLONIX_PLAIN:-}" ] || return 0
[ ! -e "${XDG_CONFIG_HOME:-$HOME/.config}/tlonix/plain-shell" ] || return 0
TLONIX_SHELL_LOADED=1

# What you typed stays: from every window, with its time, once.
shopt -s histappend cmdhist checkwinsize
# (Not ignoreboth: that is this and "ignoredups", which would hide from tlonix
# explain that the same command was run again. erasedups keeps it once anyway.)
HISTCONTROL=ignorespace:erasedups
HISTSIZE=100000
HISTFILESIZE=200000
HISTTIMEFORMAT='%F %T  '

# A command that is not on this computer: where it is, and nothing done about
# it. It asks no question and uses no network, so pasted text and programs
# that type into a shell get an answer they can read. Yours, if you have one.
if ! declare -F command_not_found_handle >/dev/null; then
  command_not_found_handle() {
    local package= once=
    case $1 in
    @commands@
    esac
    printf '%s is not on this computer.\n' "$1" >&2
    [ -z "$once" ] || printf '  Try it once:  nix shell nixpkgs#%s\n' "$package" >&2
    printf '  Keep it:      tlonix virgil install %s\n' "${package:-$1}" >&2
    return 127
  }
fi

# The last command that failed stays in this shell's own memory, for `tlonix
# explain`: not on the disk, and not given to any other program. Ctrl+C (130)
# and Ctrl+Z (148) are not failures. A command typed after a space is not in
# the history, so it is not known here either: the last line of the history is
# the one from before, and is not taken for it.
__tlonix_ended() {
  local code=$? last seen=${__tlonix_seen-first}
  last=$(HISTTIMEFORMAT='%s ' history 1)
  __tlonix_seen=$last
  # (Before the first prompt nothing was typed: what ended was a start file.)
  if [ "$seen" = first ] || [ "$last" = "$seen" ]; then return $code; fi
  case $code in 0 | 130 | 148) return $code ;; esac
  # "  501  1766561234 make all": without its number and its time.
  last=${last#"${last%%[![:space:]]*}"}
  last=${last#*[[:space:]]}
  last=${last#"${last%%[![:space:]]*}"}
  last=${last#* }
  case $last in 'tlonix explain'*) return $code ;; esac
  __tlonix_failed=("$last" $code "$PWD")
  return $code
}
PROMPT_COMMAND=(__tlonix_ended "${PROMPT_COMMAND[@]}")
tlonix() {
  if [ "${1:-}" = explain ] && [ -n "${__tlonix_failed:-}" ]; then
    TLONIX_FAILED_COMMAND=${__tlonix_failed[0]} TLONIX_FAILED_CODE=${__tlonix_failed[1]} \
      TLONIX_FAILED_FOLDER=${__tlonix_failed[2]} command tlonix "$@"
  else
    command tlonix "$@"
  fi
}

# A terminal that cannot draw (a serial line, an editor's dumb pane) gets
# the settings above and nothing that paints.
case ${TERM:-dumb} in dumb | linux) return 0 ;; esac

case ":$PATH:" in *":@out@/bin:"*) ;; *) PATH="$PATH:@out@/bin" ;; esac
# The colours are the terminal's own, so they can be read by day and by night.
# In the terminals Tlonix brings, colour 179 is the desktop's accent; in others
# it is a pale gold, lost on a light ground, and their yellow (3) is safer.
case $TERM:${TERM_PROGRAM:-} in xterm-kitty:* | xterm-ghostty:* | alacritty:* | *:WezTerm) __tlonix_accent=179 ;; *) __tlonix_accent=3 ;; esac

eval "$(@fzf@ --bash)"
# (Numbers, 8 is the grey: a project may bring an older fzf, which knows no names.)
export FZF_DEFAULT_OPTS="${FZF_DEFAULT_OPTS:---height=40% --layout=reverse --border=rounded --color=16,fg:-1,bg:-1,gutter:8:dim,fg+:-1:bold,bg+:-1,hl:$__tlonix_accent,hl+:$__tlonix_accent:bold,pointer:$__tlonix_accent,prompt:$__tlonix_accent,marker:$__tlonix_accent,spinner:$__tlonix_accent,border:8,info:8,header:8}"

eval "$(@zoxide@ init bash)"

# The prompt: yours if you have one (~/.config/starship.toml), else Tlonix's.
if [ -z "${STARSHIP_CONFIG:-}" ] && [ ! -e "${XDG_CONFIG_HOME:-$HOME/.config}/starship.toml" ]; then
  export STARSHIP_CONFIG=@out@/share/tlonix/starship-$__tlonix_accent.toml
fi
unset __tlonix_accent
eval "$(@starship@ init bash)"
