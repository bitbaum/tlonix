# tlonix-loki: this computer on your Loki account.
#
#   tlonix-loki sign-in     put this computer on your account
#   tlonix-loki status      whether it is, and whether Loki knows it
#   tlonix-loki sign-out    take it off again
#
# Signing in shows a short code; you type it in Loki and say yes there, and the
# computer collects its own key. That key is kept in one file in your home
# folder that only you can read, where the agent looks for it. Pairing also
# keeps the machine id and the machine key Loki issues, in ~/.loki, where the
# agent reads them (since 0.8.110). None of these is shown, and none is an argument of
# a program (others could read it there).
# `sign-in --key` takes a key you made in Loki instead.
# `sign-in --repair` asks for a new machine key by code, for a computer that
# is already connected (the same path as the agent's --repair).
# LOKI_URL is set by the package (tlonix.loki.url).

umask 077

service=loki-agent.service
dir="$HOME/.config/loki"
key_file="$dir/fleet-runner-token"
loki_dir="$HOME/.loki"
machine_id_file="$loki_dir/machine-id"
machine_key_file="$loki_dir/machine-key"
keys_page="$LOKI_URL/settings#agent"
code_page="$LOKI_URL/compute?add=code"

die() {
  echo "tlonix-loki: $*" >&2
  exit 1
}

usage() {
  cat <<HELP
Usage: tlonix-loki sign-in [--key | --repair] | status | sign-out

  sign-in    puts this computer on your Loki account ($LOKI_URL).
             It shows a code: type it in Loki and say yes.
             With --key it asks for a key you made in Loki instead.
             With --repair it asks for a new machine key by code, for a
             computer that is already connected.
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

# The answer to one question to Loki; what is sent goes in by stdin.
post() {
  curl --silent --max-time 20 --header 'Content-Type: application/json' --data-binary @- "$LOKI_URL$1" || true
}

# Writes $2 to $1 so that only this person can read it: a neighbour file,
# then a rename, so a crash leaves either the old file or the new one.
keep_secret() {
  local dest=$1 value=$2 parent new
  parent=$(dirname "$dest")
  mkdir -p "$parent"
  chmod 700 "$parent"
  new=$(mktemp "$dest.XXXXXX")
  printf '%s\n' "$value" >"$new"
  chmod 600 "$new"
  mv -f "$new" "$dest"
}

# The token file has no trailing newline: the agent trims, and the tests
# hold the file to the key alone.
keep_token() {
  local dest=$1 value=$2 parent new
  parent=$(dirname "$dest")
  mkdir -p "$parent"
  chmod 700 "$parent"
  new=$(mktemp "$dest.XXXXXX")
  printf '%s' "$value" >"$new"
  chmod 600 "$new"
  mv -f "$new" "$dest"
}

id_ok() {
  [[ "$1" =~ ^[a-z0-9][a-z0-9-]{7,63}$ ]]
}

machine_key_ok() {
  [[ "$1" =~ ^mk_[0-9a-f]{64}$ ]]
}

# Shows a code, waits for the yes in Loki and sets $key, $machine_id and
# $machine_key. Pairing asks Loki for a host key (pair: true).
key_by_code() {
  local answer pair_code secret every until
  answer=$(jq -n --arg name "$(uname -n)" '{name: $name, pair: true}' | post /api/agent/pair)
  pair_code=$(jq -r '.code // empty' <<<"$answer" 2>/dev/null || true)
  secret=$(jq -r '.secret // empty' <<<"$answer" 2>/dev/null || true)
  [ -n "$pair_code" ] && [ -n "$secret" ] ||
    die "Loki gave no code ($(jq -r '.error // empty' <<<"$answer" 2>/dev/null || true)$LOKI_URL). Nothing was changed."
  every=$(jq -r '.everySeconds // 3' <<<"$answer")
  until=$(($(date +%s) + $(jq -r '.forSeconds // 600 | floor' <<<"$answer")))
  cat <<SAY

  Code: $pair_code

Type it in Loki and say yes: $code_page#$pair_code
SAY
  # Behind the "#" the code stays in the browser: Loki's page asks at once, and nobody types it.
  if [ -t 1 ] || [ "$window" = yes ]; then xdg-open "$code_page#$pair_code" >/dev/null 2>&1 || true; fi
  while [ "$(date +%s)" -lt "$until" ]; do
    sleep "$every"
    answer=$(jq -n --rawfile secret <(printf '%s' "$secret") '{secret: $secret}' | post /api/agent/pair/claim)
    case "$(jq -r '.state // empty' <<<"$answer" 2>/dev/null || true)" in
      added)
        key=$(jq -r '.token // empty' <<<"$answer")
        machine_id=$(jq -r '.machineId // empty' <<<"$answer")
        machine_key=$(jq -r '.machineKey // empty' <<<"$answer")
        return
        ;;
      over) break ;;
    esac
  done
  die "the code is over. Nothing was changed. For a new one: tlonix-loki sign-in"
}

keep_pairing() {
  keep_token "$key_file" "$key"
  if [ -n "${machine_id:-}" ] && [ -n "${machine_key:-}" ]; then
    if ! id_ok "$machine_id" || ! machine_key_ok "$machine_key"; then
      die "Loki issued a machine identity this computer cannot keep. Nothing more was changed."
    fi
    keep_secret "$machine_id_file" "$machine_id"
    keep_secret "$machine_key_file" "$machine_key"
  elif [ "${repair:-no}" = yes ]; then
    die "Loki issued no machine key. Nothing more was changed."
  fi
}

sign_in() {
  local key="" new window=no repair=no machine_id="" machine_key=""
  case "${1:-}" in
    "" | --key) ;;
    --repair) repair=yes ;;
    --window) window=yes ;; # (started by `tlonix account link`, with no terminal of its own)
    *) die "sign-in takes --key, --repair or nothing" ;;
  esac
  [ "$(id -u)" -ne 0 ] || die "sign in as yourself, not as root: the agent runs as you"
  systemctl --user cat "$service" >/dev/null 2>&1 ||
    die "the agent is not on this computer yet (tlonix.loki.enable = true;)"
  if [ "$repair" = yes ] && [ ! -s "$key_file" ]; then
    die "this computer is not signed in. To put it on your Loki account: tlonix-loki sign-in"
  fi
  if [ "${1:-}" != --key ]; then
    key_by_code
  elif [ -t 0 ]; then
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

  keep_pairing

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
  if [ -s "$machine_key_file" ]; then
    echo "This computer has a machine key, for viewing and control from Loki."
  else
    echo "This computer has no machine key yet. Pair it again: tlonix-loki sign-in --repair"
  fi
  if [ "$running" = yes ]; then
    echo "The agent is running."
  else
    echo "The agent is not running: journalctl --user -u loki-agent"
    return 1
  fi
}

sign_out() {
  systemctl --user stop "$service" 2>/dev/null || true
  rm -f "$key_file" "$machine_id_file" "$machine_key_file"
  echo "Signed out: the agent is stopped and the key is gone from this computer."
  echo "To make the key worthless everywhere, revoke it: $keys_page"
}

case "${1:-}" in
  sign-in) sign_in "${2:-}" ;;
  status) status ;;
  sign-out) sign_out ;;
  -h | --help | help) usage ;;
  *)
    usage >&2
    exit 2
    ;;
esac
