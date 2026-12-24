# tlonix-loki: this computer on your Loki account.
#
#   tlonix-loki sign-in     put this computer on your account
#   tlonix-loki status      whether it is, and whether Loki knows it
#   tlonix-loki sign-out    take it off again
#
# The key Loki gives you is kept in one file in your home folder that only you
# can read, where the agent looks for it. It is typed or pasted without being
# shown, and is never an argument of a program (others could read it there).
# LOKI_URL is set by the package (tlonix.loki.url).

service=loki-agent.service
dir="$HOME/.config/loki"
key_file="$dir/fleet-runner-token"
keys_page="$LOKI_URL/settings#agent"

die() {
  echo "tlonix-loki: $*" >&2
  exit 1
}

usage() {
  cat <<HELP
Usage: tlonix-loki sign-in | status | sign-out

  sign-in    puts this computer on your Loki account ($LOKI_URL).
             It opens the page where Loki makes a key; paste the key here.
  status     whether this computer is on your account
  sign-out   stops the agent and removes the key from this computer

The computer is then on Loki's Compute page while you are logged in here.
Log of the agent: journalctl --user -u loki-agent
HELP
}

# Asks Loki whose key this is. Sets $code and $name.
ask_loki() {
  local answer
  answer=$(printf 'Authorization: Bearer %s\n' "$1" |
    curl --silent --max-time 20 --header @- --write-out '\n%{http_code}' "$LOKI_URL/api/agent/register") || true
  code=${answer##*$'\n'}
  name=$(jq -r '.user.name // empty' <<<"${answer%$'\n'*}" 2>/dev/null || true)
}

sign_in() {
  local key new
  [ "$(id -u)" -ne 0 ] || die "sign in as yourself, not as root: the agent runs as you"
  systemctl --user cat "$service" >/dev/null 2>&1 ||
    die "the agent is not on this computer yet (tlonix.loki.enable = true;)"
  if [ -t 0 ]; then
    cat <<SAY
1. Sign in to Loki on the page that opens: $keys_page
2. Give this computer a name there, press Generate, and copy the key (ck_...).
3. Paste it here and press Enter. It is not shown.
SAY
    xdg-open "$keys_page" >/dev/null 2>&1 || true
    read -rsp "Key: " key
    echo
  else
    read -r key || true
  fi
  key=${key//[[:space:]]/}
  [[ "$key" =~ ^ck_[A-Za-z0-9_-]+$ ]] || die "that is not a key from Loki: it starts with ck_. Nothing was changed."

  ask_loki "$key"
  case "$code" in
    200) ;;
    401) die "Loki does not know this key. Make a new one: $keys_page" ;;
    000 | "") die "Loki did not answer ($LOKI_URL). Nothing was changed." ;;
    *) die "Loki did not accept the check (HTTP $code). Nothing was changed." ;;
  esac

  mkdir -p "$dir"
  new=$(mktemp "$key_file.XXXXXX") # (readable by its owner alone)
  printf '%s' "$key" >"$new"
  mv -f "$new" "$key_file"

  systemctl --user restart "$service" || die "the key is kept, but the agent did not start: journalctl --user -u loki-agent"
  echo "Signed in${name:+ as $name}. This computer appears in about a minute: $LOKI_URL/compute"
}

status() {
  if [ ! -s "$key_file" ]; then
    echo "Not signed in. To put this computer on your Loki account: tlonix-loki sign-in"
    return 1
  fi
  local running=no
  if systemctl --user is-active --quiet "$service"; then running=yes; fi
  ask_loki "$(<"$key_file")"
  case "$code" in
    200) echo "Loki knows this computer${name:+ (the account of $name)}." ;;
    401)
      echo "Loki no longer accepts this computer's key. Sign in again: tlonix-loki sign-in"
      return 1
      ;;
    *) echo "Signed in, but Loki does not answer now ($LOKI_URL)." ;;
  esac
  if [ "$running" = yes ]; then
    echo "The agent is running."
  else
    echo "The agent is not running: journalctl --user -u loki-agent"
    return 1
  fi
}

sign_out() {
  systemctl --user stop "$service" 2>/dev/null || true
  rm -f "$key_file"
  echo "Signed out: the agent is stopped and the key is gone from this computer."
  echo "To make the key worthless everywhere, revoke it: $keys_page"
}

case "${1:-}" in
  sign-in) sign_in ;;
  status) status ;;
  sign-out) sign_out ;;
  -h | --help | help) usage ;;
  *)
    usage >&2
    exit 2
    ;;
esac
