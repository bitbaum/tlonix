# Tab after `tlonix`: its words, and what each of them takes. The names of
# Worlds, helpers and kinds come from the command itself (tlonix __names).
_tlonix() {
  local cur=${COMP_WORDS[COMP_CWORD]} words="" sub=${COMP_WORDS[1]:-}
  COMPREPLY=()
  if [ "$COMP_CWORD" -eq 1 ]; then
    words="@words@ --help --version"
  else
    case "$sub" in
      update | rollback) words="--yes --help" ;;
      world | worlds)
        if [ "$COMP_CWORD" -eq 2 ]; then
          words="list set --help"
        elif [ "${COMP_WORDS[2]}" = set ]; then
          words="next today none $(tlonix __names worlds 2>/dev/null)"
        fi
        ;;
      code) words="$(tlonix __names helpers 2>/dev/null) --here --box --list --default --help" ;;
      env) words="$(tlonix __names kinds 2>/dev/null) --list --yes --help" ;;
      new) [ "$COMP_CWORD" -eq 2 ] || words="$(tlonix __names kinds 2>/dev/null) --yes" ;;
      web) [ "$COMP_CWORD" -ne 2 ] || words="add list remove --help" ;;
      git) words="key --help" ;;
      backup)
        if [ "$COMP_CWORD" -eq 2 ]; then
          words="setup status list restore check phrase off --help"
        elif [ "$sub/${COMP_WORDS[2]}" = backup/restore ] && [[ "$cur" == -* ]]; then
          words="--all --from --to --keep --replace --other --yes"
        elif [[ " restore list setup " == *" ${COMP_WORDS[2]} "* ]]; then
          compopt -o filenames 2>/dev/null
          mapfile -t COMPREPLY < <(compgen -f -- "$cur")
          return
        elif [ "${COMP_WORDS[2]}" = status ]; then
          words="--json"
        fi
        ;;
      shell) words="plain comfort colours status --help" ;;
      account) [ "$COMP_CWORD" -ne 2 ] || words="link status report steer unlink --help" ;;
      setup)
        if [ "$COMP_CWORD" -eq 2 ]; then
          words="save show restore --help"
        else
          mapfile -t COMPREPLY < <(compgen -f -- "$cur")
          return
        fi
        ;;
      help) words="@words@" ;;
      doctor) words="--json --report --help" ;;
      status | generations) words="--help" ;;
    esac
  fi
  mapfile -t COMPREPLY < <(compgen -W "$words" -- "$cur")
}
complete -F _tlonix tlonix
