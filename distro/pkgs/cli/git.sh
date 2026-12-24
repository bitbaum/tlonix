# ── git ─────────────────────────────────────────────────────────────────────
help_git() {
  cat <<'HELP'
Usage: tlonix git
       tlonix git key

Sets git up with a few questions: your name, your address, and a key for this
computer if you want one. What it will change is shown first, and nothing
happens until you say yes. Nothing is sent anywhere.

  key    prints the public half of your key, to paste where your projects
         live (GitHub, GitLab, Codeberg). The private half stays in ~/.ssh.

What is written is your own ~/.gitconfig. To take a line back:
  git config --global --unset user.name
HELP
}

# The person's public key file, the newest kind first; or nothing.
public_key() {
  local f
  for f in id_ed25519 id_ed25519_sk id_ecdsa_sk id_ecdsa id_rsa; do
    if [ -r "$HOME/.ssh/$f.pub" ]; then
      echo "$HOME/.ssh/$f.pub"
      return 0
    fi
  done
  return 1
}

show_key() {
  echo "Your public key ($1), one line:"
  echo
  cat "$1"
  echo
  echo "Paste it where your projects live. On GitHub: github.com/settings/keys, New SSH key."
  echo "On GitLab and Codeberg: Settings, SSH keys. This half may be seen by anybody."
}

# ask <question> <what stands there now>: the answer is in $answer.
answer=""
ask() {
  printf '%s%s: ' "$1" "${2:+ [$2]}"
  if ! read -r answer; then
    echo
    echo "Nothing was changed."
    exit 1
  fi
  answer=${answer:-$2}
}

cmd_git() {
  local name email key cmd
  case "${1:-}" in
    "") ;;
    key)
      key=$(public_key) || die "there is no key in ~/.ssh yet. To make one: tlonix git"
      show_key "$key"
      return 0
      ;;
    *)
      if is_help "$1"; then help_git; return 0; fi
      die "git: only 'key', or nothing (see: tlonix git --help)"
      ;;
  esac

  name=$(git config --global user.name || true)
  email=$(git config --global user.email || true)
  key=$(public_key || true)
  if [ ! -t 0 ]; then
    echo "Name:   ${name:-not set}"
    echo "Email:  ${email:-not set}"
    echo "Key:    ${key:-none}"
    echo "To set them, run this in a terminal: tlonix git"
    return 0
  fi

  echo "Git writes a name and an address into every change you save. Whoever can"
  echo "see the project can see both. (GitHub gives you an address that hides your"
  echo "own: github.com/settings/emails.)"
  local -a run=()
  local old_name=$name old_email=$email make_key=no
  while :; do
    ask "Name" "$old_name"
    name=$answer
    [ -z "$name" ] || break
  done
  while :; do
    ask "Email" "$old_email"
    email=$answer
    [[ "$email" =~ ^[^[:space:]@]+@[^[:space:]@]+$ ]] && break
    echo "That is not an address."
  done
  if [ -z "$key" ] && [ -e "$HOME/.ssh/id_ed25519" ]; then
    echo "There is a key in ~/.ssh/id_ed25519 without its public half; it is left alone."
  elif [ -z "$key" ] && have ssh-keygen; then
    echo "With a key you send and fetch projects without a password. It is made and"
    echo "kept on this computer."
    ask "Make one? (y/N)" ""
    case "$answer" in y | Y | yes | Yes | YES) make_key=yes ;; esac
  fi

  [ "$name" = "$old_name" ] || run+=("user.name=$name")
  [ "$email" = "$old_email" ] || run+=("user.email=$email")
  # Without this git says a paragraph about it at every new project.
  [ -n "$(git config --get init.defaultBranch || true)" ] || run+=("init.defaultBranch=main")

  if [ "${#run[@]}" -gt 0 ] || [ "$make_key" = yes ]; then
    echo
    echo "This will run:"
    for cmd in "${run[@]}"; do show_cmd git config --global "${cmd%%=*}" "${cmd#*=}"; done
    if [ "$make_key" = yes ]; then
      show_cmd ssh-keygen -t ed25519 -C "$email" -f "$HOME/.ssh/id_ed25519"
      echo "It asks for a passphrase: with one, a stolen disk is not a stolen key, and"
      echo "you type it once each time you log in. Empty means none."
    fi
    confirm no
    for cmd in "${run[@]}"; do
      git config --global "${cmd%%=*}" "${cmd#*=}" ||
        die "git's settings could not be written. If another program keeps them (Home Manager), set them there"
    done
    if [ "$make_key" = yes ]; then
      (umask 077 && mkdir -p "$HOME/.ssh")
      ssh-keygen -q -t ed25519 -C "$email" -f "$HOME/.ssh/id_ed25519" || die "the key was not made; your name and address are set"
      key="$HOME/.ssh/id_ed25519.pub"
    fi
    echo "Git is set up."
  else
    echo "Git is set up already; nothing was changed."
  fi
  if [ -n "$key" ]; then
    echo
    show_key "$key"
  fi
}
