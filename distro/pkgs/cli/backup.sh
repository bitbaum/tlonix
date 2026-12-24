# ── backup ──────────────────────────────────────────────────────────────────
# A person's files, encrypted, on a drive they plug in. The work is restic's;
# this chooses the drive, keeps the phrase, and says in words what happened.
#
# What it must never do, and where that is seen to:
#   write over a file          restore makes everything ready beside, then links in
#                              only what is missing (backup_merge)
#   write to another disk      the drive is known by its number, and looked up
#                              each time (backup_open): never by a folder's name
#   show the phrase            it goes through a pipe, never into an argument or
#                              the environment; on the screen it is on a page of
#                              its own that leaves nothing to scroll back to
#   call a half one whole      a backup counts when restic has written its last
#                              file; one that broke off is looked over next time;
#                              what a failing drive gives back in part is put
#                              aside and named, and the rest comes back
PATH="$PATH:@backup_tools@" # (at the end: what the system has comes first)
backup_words="@backup_words@"
backup_conf="${XDG_CONFIG_HOME:-$HOME/.config}/tlonix/backup.json"
backup_state="${XDG_STATE_HOME:-$HOME/.local/state}/tlonix/backup.json"
backup_disks="${TLONIX_DISKS:-/dev/disk/by-uuid}"
backup_folder="Tlonix backup"
# The kinds of disk a person plugs in. (Nothing over the network.)
backup_kinds='["ext4","ext3","ext2","btrfs","xfs","f2fs","bcachefs","exfat","vfat","ntfs","ntfs3"]'

help_backup() {
  cat <<'HELP'
Usage: tlonix backup                      back up now
       tlonix backup setup                choose a drive, and get your phrase
       tlonix backup status [--json]      when the last one was, and how it went
       tlonix backup list [FILE]          the backups, or the versions of one file
       tlonix backup restore FILE         one file or folder, as it was
       tlonix backup restore --all        your whole home folder
       tlonix backup check                read everything on the drive back once
       tlonix backup phrase               show your phrase again
       tlonix backup off                  stop; what is on the drive stays

Your home folder and this computer's description (/etc/nixos), encrypted, on a
drive you plug in. Nothing goes over the network. Once set up, it runs by
itself once a day when the drive is there, and does nothing when it is not.

The phrase is eight words. Without it nobody can open the backup: not you, and
not us. Write it on paper. If the paper is lost, "phrase" shows it for as long
as this computer has it. It is never taken from the command line.

restore
  --from DATE    an earlier backup: 2026-12-20, or a name from "backup list"
  --to FOLDER    put it into this folder instead
  Nothing that is there now is written over. A file you still have gets the
  old one beside it, with its date. With --all, where a file here differs, it
  asks which of the two you want:
  --keep         the ones here stay
  --replace      the backup's; the ones here are kept in a folder of their own
  --other        from another backup than this computer's: asks for its phrase
  A new computer needs only the drive and the phrase. The computer's description
  comes back to a folder you name: tlonix backup restore /etc/nixos --to FOLDER

Left out, because it can be made or fetched again: ~/.cache, the wastebasket,
node_modules, .direnv, folders that programs mark as a cache (Rust's target is
one), Steam's games (not what you saved in them), models of Ollama, and
containers with all that is in them, also their data. Another disk or
subvolume inside your home is not in it either; "status" names them. Of a link
only the link is kept. A file that changes while it is read can be caught half
way: close a virtual machine or a database first.

Kept: a backup for each of the last 14 days that had one, then one a week for
8 weeks, one a month for two years, one a year after that. Older ones make room.
HELP
}

# ── small things ──
bignum() { awk -v n="${1:-0}" 'BEGIN { if (n >= 1e9) printf "%.1f GB", n / 1e9; else if (n >= 1e6) printf "%.0f MB", n / 1e6; else printf "%.0f kB", n / 1e3 }'; }
count_of() { if [ "$1" = 1 ]; then echo "1 $2"; else echo "$1 $2s"; fi; }
backup_get() { jq -r ".$1 // \"\"" "$backup_conf" 2>/dev/null || true; }
backup_was() { jq -r ".$1 // \"\"" "$backup_state" 2>/dev/null || true; }
# backup_note JQ [--arg …]: how it went, written so that half a file is never left.
backup_note() {
  local filter=$1 old
  shift
  mkdir -p "${backup_state%/*}"
  old=$(jq -c . "$backup_state" 2>/dev/null) || old='{}'
  jq "$@" "$filter" <<<"${old:-{\}}" >"$backup_state.new" && mv -f "$backup_state.new" "$backup_state"
}
# backup_went WORD [moment]: how it ended, with the last thing restic said.
# shellcheck disable=SC2016 # ($why and the others are jq's)
backup_went() {
  backup_note '.result = $why | .said = $said | if $at != "" then .tried = $at else . end' \
    --arg why "$1" --arg at "${2:-}" --arg said "$([ ! -s "$work/err" ] || backup_said)"
}
# What a glob means nothing in.
plain_glob() { printf '%s' "$1" | sed 's/[][*?\\]/\\&/g'; }

# A page of its own, gone afterwards: the terminal keeps nothing of it.
page_on() { if [ -t 1 ]; then printf '\033[?1049h\033[H\033[2J'; page=yes; fi; }
page_off() { if [ "$page" = yes ]; then printf '\033[2J\033[?1049l'; page=no; fi; }
page=no

# ── the drive ──
# Each filesystem on a disk that holds nothing of this system, as JSON:
# {uuid, label, path, mount, size}. (A second part of the same disk is no
# backup: the two break together.)
backup_drives() {
  local home
  home=$(findmnt -J -o TARGET -T "$HOME" 2>/dev/null | jq -r '.filesystems[0].target // "/"' 2>/dev/null || echo /)
  lsblk -J -b -o NAME,PATH,UUID,LABEL,FSTYPE,MOUNTPOINTS,SIZE,MODEL 2>/dev/null | jq -c --arg home "$home" --argjson kinds "$backup_kinds" '
    def all: ., (.children[]? | all);
    .blockdevices[]
    | select([all | .mountpoints[]? | select(. != null)] | any(IN("/", "/nix", "/nix/store", "/boot", "/efi", "/home", "/iso", "[SWAP]", $home)) | not)
    | (.model // "") as $model | all
    | select(.uuid and (.fstype as $f | $kinds | index($f)))
    | {uuid, path, size: (.size | tonumber), mount: ([.mountpoints[]? | select(. != null)][0]),
       label: ((.label // (if $model == "" then "a drive with no name" else $model | gsub("^ +| +$"; "") end)) | gsub("[[:cntrl:]]"; ""))}' 2>/dev/null || true
}

backup_mount_of() { findmnt -J -o TARGET -S "UUID=$1" 2>/dev/null | jq -r '.filesystems[0].target // ""' 2>/dev/null || true; }

# backup_open UUID: the drive's folder is in $place. If it is plugged in and
# not open, it is opened, and closed again at the end.
place="" opened=""
backup_open() {
  place=$(backup_mount_of "$1")
  [ -z "$place" ] || return 0
  [ -e "$backup_disks/$1" ] || return 1
  udisksctl mount --no-user-interaction -b "$backup_disks/$1" >/dev/null 2>&1 || return 1
  place=$(backup_mount_of "$1")
  [ -n "$place" ] || return 1
  opened=$1
}
backup_close() {
  [ -n "$opened" ] || return 0
  sync -f "$place" 2>/dev/null || true
  if udisksctl unmount --no-user-interaction -b "$backup_disks/$opened" >/dev/null 2>&1; then opened=""; fi
}
backup_leave() {
  page_off
  backup_close
  if [ -n "${work:-}" ]; then rm -f "$work"/out "$work"/err "$work"/list; rmdir "$work" 2>/dev/null || true; fi
}
# What each command that touches the drive begins with.
work=""
backup_begin() {
  # (In memory where it can be: a full disk is a reason to back up.)
  work=$(mktemp -d -p "$([ -w "${XDG_RUNTIME_DIR:-/nonexistent}" ] && echo "$XDG_RUNTIME_DIR" || echo "${TMPDIR:-/tmp}")")
  trap backup_leave EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM HUP
}

# ── the phrase ──
unset phrase # (one that came from outside would go on to every program)
phrase=""
backup_new_phrase() { shuf -r -n 8 --random-source=/dev/urandom "$backup_words" | paste -sd' '; }

# Whether $phrase can be one; else what is wrong with it. (It is told which
# word: the list has no two that begin with the same four letters.)
backup_phrase_fits() {
  local w n=0 near
  for w in $phrase; do
    n=$((n + 1))
    grep -qxF -- "$w" "$backup_words" && continue
    near=$(grep -m1 -- "^$(printf '%.3s' "${w//[^a-z]/}")" "$backup_words" || true)
    echo "Word $n is not one of the words${near:+ (is it like \"$near\"?)}."
    return 1
  done
  [ "$n" = 8 ] || { echo "The phrase has eight words; this has $n."; return 1; }
}

# Asks for it: on a page of its own, or as a line from a pipe.
backup_ask_phrase() {
  local wrong
  if [ -t 0 ]; then
    page_on
    while :; do
      printf '%s\n\n> ' "The eight words of your phrase, with a space between them:"
      if ! read -r phrase; then page_off; die "nothing was changed"; fi
      phrase=$(tr '[:upper:]' '[:lower:]' <<<"$phrase" | tr -s '[:space:]' ' ' | sed 's/^ //; s/ $//')
      if wrong=$(backup_phrase_fits); then break; fi
      printf '\n%s\n\n' "$wrong"
    done
    page_off
  else
    read -r phrase || true
    phrase=$(tr '[:upper:]' '[:lower:]' <<<"$phrase" | tr -s '[:space:]' ' ' | sed 's/^ //; s/ $//')
    [ -n "$phrase" ] || die "the phrase is needed: run this in a terminal"
    wrong=$(backup_phrase_fits) || die "$wrong"
  fi
}

# In the keyring, under the number of the backup it opens.
backup_keep_phrase() { printf '%s' "$phrase" | timeout 60 secret-tool store --label="Tlonix backup: your phrase" service tlonix-backup backup "$1" 2>/dev/null; }
backup_kept_phrase() { phrase=$(timeout 60 secret-tool lookup service tlonix-backup backup "$1" 2>/dev/null) && [ -n "$phrase" ]; }

# ── restic ──
repo=""
# The phrase comes through a pipe of its own; nothing of the person's own
# restic settings gets in the way.
bk() {
  env -u RESTIC_PASSWORD -u RESTIC_PASSWORD_COMMAND -u RESTIC_PASSWORD_FILE -u RESTIC_KEY_HINT \
    -u RESTIC_REPOSITORY_FILE -u RESTIC_FROM_REPOSITORY -u RESTIC_HOST -u RESTIC_COMPRESSION \
    RESTIC_REPOSITORY="$repo" RESTIC_PROGRESS_FPS=1 \
    restic --password-file /dev/fd/3 "$@" 3< <(printf '%s' "$phrase")
}

# The last thing restic said was wrong, from its JSON or its words.
backup_said() { { jq -Rr 'fromjson? | .message // .error.message // empty' "$work/err"; grep -v '^{' "$work/err"; } 2>/dev/null | grep -v '^ *$' | tail -1 | cut -c1-300 || true; }

# Why it did not go: a word for the state file, from restic's end and the drive.
backup_why() { # its exit code
  if [ "$1" = 130 ] || [ "$1" = 143 ]; then echo stopped
  elif [ ! -r "$repo/config" ]; then echo drive
  elif [ "$1" = 12 ]; then echo phrase
  elif [ "$1" = 11 ]; then echo busy
  elif grep -qi 'no space left' "$work/err" || [ "$(df -Pk "$place" 2>/dev/null | awk 'NR == 2 { print $4 }')" -lt 20000 ] 2>/dev/null; then echo full
  elif grep -qi 'read-only file system' "$work/err"; then echo readonly
  else echo other; fi
}
# The same for a look over the drive, where what has no other name is damage.
backup_why_check() {
  local why
  why=$(backup_why "$1")
  [ "$why" != other ] || why=damaged
  echo "$why"
}
backup_in_words() {
  local label
  label=$(backup_get label)
  case "$1" in
    drive) echo "the drive went away in the middle" ;;
    full) echo "the drive \"$label\" is full" ;;
    phrase) echo "the phrase does not open it" ;;
    keyring) echo "the phrase could not be read from your keyring" ;;
    gone) echo "the backup is not on the drive \"$label\" any more" ;;
    busy) echo "something was at work on that drive less than half an hour ago" ;;
    readonly) echo "the drive can only be read, not written" ;;
    stopped) echo "it was stopped" ;;
    damaged) echo "something on the drive is damaged" ;;
    *) echo "it broke off$(s=$(backup_was said); [ -z "$s" ] || echo ": $s")" ;;
  esac
}

backup_ready() { [ -r "$backup_conf" ] || die "no backup is set up on this computer yet: tlonix backup setup"; }

# The person's own drive, open, and the phrase: for a computer that is set up.
backup_reach() {
  backup_ready
  backup_open "$(backup_get drive)" || die "the drive \"$(backup_get label)\" is not here. Plug it in and try again"
  repo="$place/$(backup_get folder)"
  [ -e "$repo/config" ] || die "$(backup_in_words gone). (Looked in $repo)"
  [ -r "$repo/config" ] || die "the backup belongs to another user of the drive. To make it yours: sudo chown -R $(id -un) $(printf '%q' "$repo")"
  if ! backup_kept_phrase "$(backup_get repo)"; then
    [ "${1:-}" != quiet ] || return 1
    echo "Your keyring does not have the phrase, or is closed." >&2
    backup_ask_phrase
  fi
}

# ── what goes in ──
backup_leave_out() { # one of restic's arguments a line
  local p
  for p in "$HOME/.cache" "$HOME/.local/share/Trash" "$HOME/.local/share/containers" \
    "$HOME/.local/share/baloo" "$HOME/.ollama/models" "$HOME/.local/state/tlonix/before" \
    "$HOME/.local/share/Steam/steamapps/common" "$HOME/.local/share/Steam/steamapps/shadercache" \
    "$HOME/.local/share/Steam/steamapps/downloading" "$HOME/.tlonix-restore-*" \
    "$backup_conf" "$backup_state" node_modules .direnv __pycache__; do
    printf -- '--exclude=%s\n' "$p"
  done
  printf '%s\n' --exclude-caches --one-file-system
}

# Other disks and subvolumes inside the home folder: they are not in it.
backup_elsewhere() {
  local own
  own=$(stat -c %d "$HOME")
  find "$HOME" -maxdepth 4 -path "$HOME/.cache" -prune -o -type d -printf '%D %p\n' 2>/dev/null |
    awk -v own="$own" '{ d = $1; sub(/^[0-9]+ /, ""); if (d != own && !(last != "" && index($0, last "/") == 1)) { print; last = $0 } }' || true
}

# The computer's description goes along, where every file of it may be read.
backup_paths() {
  echo "$HOME"
  case "$flake_dir/" in "$HOME"/*) return 0 ;; esac
  [ -r "$flake_dir/flake.nix" ] && [ -z "$(find "$flake_dir" ! -readable -print -quit 2>/dev/null)" ] || return 0
  echo "$flake_dir"
}

# ── back up ──
# "43% of 28.1 GB, about 6 minutes left", in one line that is written over.
backup_progress() {
  if [ ! -t 1 ]; then grep -F '"message_type":"summary"' >"$1" || true; return 0; fi
  jq --unbuffered -rR --arg keep "$1" 'fromjson? | if .message_type == "status" then
      "\(.percent_done * 100 | floor)% of \((.total_bytes // 0) | if . >= 1e9 then "\(. / 1e8 | round / 10) GB" else "\(. / 1e6 | ceil) MB" end)" +
      (if (.seconds_remaining // 0) > 90 then ", about \(.seconds_remaining / 60 | round) minutes left" else "" end)
    elif .message_type == "summary" then "=" + tojson else empty end' |
    while IFS= read -r line; do
      if [[ "$line" == =* ]]; then printf '%s\n' "${line#=}" >"$1"; else printf '\r\033[K  %s' "$line"; fi
    done
  printf '\r\033[K'
}

# One whole backup, on an open drive. Nothing is said of it here: the state
# file has how it went. 0: done.
backup_run() {
  local before end=0 why at p
  local -a out=() paths=() part=()
  mapfile -t out < <(backup_leave_out)
  mapfile -t paths < <(backup_paths)
  before=$(backup_was result)
  at=$(date -Is)
  : >"$work/err"
  : >"$work/out"
  backup_went running "$at"
  # (Only locks of a run that is no more.)
  bk unlock >/dev/null 2>"$work/err" || end=$?
  # The one before broke off, or the making of room after it: is what is there
  # whole? restic never counts half a backup, but a drive that was pulled out
  # can have lost what it was told.
  if [ "$end" = 0 ] && { [[ "$before" =~ ^(running|drive|damaged)$ ]] || [ "$(backup_was tidying)" = true ]; }; then
    [ ! -t 1 ] || echo "The last one broke off. Looking over what is on the drive first."
    bk check >"$work/out" 2>"$work/err" || end=$?
    if [ "$end" != 0 ]; then
      backup_went "$(backup_why_check "$end")"
      return 1
    fi
    backup_note 'del(.tidying)'
  fi
  if [ "$end" = 0 ]; then
    bk backup --json --host "$(backup_get me)" --tag "home=$HOME" "${out[@]}" -- "${paths[@]}" 2>"$work/err" |
      backup_progress "$work/out" || part=("${PIPESTATUS[@]}")
    end=${part[0]:-0}
  fi
  # 3: it is written, and some files could not be read. Those that are gone by
  # now were deleted meanwhile, which is no news.
  : >"$work/list"
  if [ "$end" = 3 ]; then
    while IFS= read -r p; do
      if [ -e "$p" ] || [ -L "$p" ]; then printf '%s\n' "$p"; fi
    done < <(jq -Rr 'fromjson? | select(.message_type == "error") | .item // empty' "$work/err" | sort -u) >"$work/list"
    end=0
  fi
  # Written, but where? A folder that stays when its drive has gone takes it too.
  if [ "$end" = 0 ] && { [ "$(backup_mount_of "$(backup_get drive)")" != "$place" ] || [ ! -r "$repo/config" ]; }; then
    backup_went drive
    return 1
  fi
  if [ "$end" != 0 ]; then
    why=$(backup_why "$end")
    backup_went "$why"
    return 1
  fi
  # shellcheck disable=SC2016
  backup_note '.result = "ok" | .good = $at | .since = null | .said = null | .unread = ($unread | split("\n") | map(select(. != "")))
      | .files = ($sum.total_files_processed // 0) | .bytes = ($sum.total_bytes_processed // 0) | .added = ($sum.data_added_packed // 0)' \
    --arg at "$at" --rawfile unread "$work/list" --argjson sum "$(jq -cR 'fromjson? | select(.message_type == "summary")' "$work/out" | tail -1 | grep . || echo '{}')"
}

# Older ones make room, once a week; and a part of what is there is read back,
# so that a drive that forgets is found out while the files are still here.
backup_tidy() {
  local now last end=0 why
  now=$(date +%s)
  last=$(backup_was tidied)
  if [ "${1:-}" != now ] && [ $((now - ${last:-0})) -lt 604800 ]; then return 0; fi
  # (Noted before: a drive pulled out in the middle of it is looked over next
  # time, though the backup itself went well.)
  backup_note '.tidying = true'
  # (--max-repack-size 0 on a full drive: only what needs no room to go.)
  if ! bk forget --quiet --host "$(backup_get me)" --group-by host --keep-daily 14 --keep-weekly 8 --keep-monthly 24 --keep-yearly 50 \
    --prune ${1:+--max-repack-size 0} >/dev/null 2>"$work/err"; then return 0; fi
  if [ -z "${1:-}" ]; then
    bk check --read-data-subset=1G >/dev/null 2>"$work/err" || end=$?
    if [ "$end" != 0 ]; then
      why=$(backup_why_check "$end")
      [ "$why" = damaged ] || return 0
      backup_went damaged
      return 1
    fi
    backup_note ".tidied = $now"
  fi
  backup_note 'del(.tidying)'
}

backup_all() {
  # One at a time, by hand or by itself.
  mkdir -p "${backup_state%/*}"
  exec 8>"$backup_state.lock"
  if ! flock -n 8; then return 75; fi
  if ! backup_run; then
    # A full drive: older ones make room, and it is tried once more.
    [ "$(backup_was result)" = full ] || return 1
    backup_tidy now
    backup_run || return 1
  fi
  backup_tidy || return 1
}

backup_goodbye() {
  if [ -n "$opened" ]; then
    backup_close
    if [ -z "$opened" ]; then echo "You can pull the drive out."; else echo "The drive is still in use: eject it in Files before you pull it out."; fi
  else
    echo "Before you pull the drive out, eject it in Files."
  fi
}

backup_result() {
  local n
  echo "Backed up: $(count_of "$(backup_was files)" file), $(bignum "$(backup_was bytes)"); new on the drive $(bignum "$(backup_was added)")."
  n=$(jq -r '.unread | length' "$backup_state")
  if [ "$n" != 0 ]; then
    echo "Not in it, because you may not read $([ "$n" = 1 ] && echo it || echo them):"
    jq -r '.unread[:10][] | "  " + .' "$backup_state"
    [ "$n" -le 10 ] || echo "  and $((n - 10)) more"
  fi
}

# What a trouble means, and what to do about it.
backup_advice() {
  case "$1" in
    drive) echo "Earlier backups are whole. Plug it in again: the next one looks everything over and goes on." ;;
    full) echo "Older backups have made what room they can. Earlier ones are whole. Free $([ -n "$place" ] && echo "some of \"$place\"" || echo some room) or use a larger drive (tlonix backup setup)." ;;
    damaged) echo "The files on this computer are not touched by it. The drive may be failing: start on another one (tlonix backup setup)." ;;
    readonly) echo "A drive that was pulled out unejected can come back like this: eject it, and plug it in again." ;;
    busy) echo "If it was pulled out of another computer in the middle, it is free again after that half hour." ;;
    *) echo "Earlier backups are whole." ;;
  esac
}

backup_trouble() {
  local result
  result=$(backup_was result)
  echo "tlonix: $([ "$result" = damaged ] || echo "not backed up: ")$(backup_in_words "$result")." >&2
  backup_advice "$result" >&2
  exit 1
}

backup_now() {
  local code=0
  backup_begin
  backup_reach
  [ ! -t 1 ] || echo "Backing up to \"$(backup_get label)\"."
  backup_all || code=$?
  [ "$code" != 75 ] || die "a backup is at work already (tlonix backup status)"
  if [ "$code" != 0 ]; then
    backup_trouble
  fi
  backup_result
  backup_goodbye
}

# From the timer, every quarter of an hour. Without the drive it looks for one
# file and is gone.
backup_by_itself() {
  local good tried result now last=0 days
  [ -r "$backup_conf" ] || return 0
  now=$(date +%s)
  good=$(backup_was good) tried=$(backup_was tried) result=$(backup_was result)
  [ -z "$good" ] || last=$(date -d "$good" +%s 2>/dev/null || echo 0)
  if [ ! -e "$backup_disks/$(backup_get drive)" ]; then
    days=$(((now - last) / 86400))
    if [ "$last" != 0 ] && [ "$days" -ge 14 ]; then
      once "backup $good" "The last backup is $days days old" "Plug in \"$(backup_get label)\", and the next one goes by itself." || true
    fi
    return 0
  fi
  # Once a day; after a trouble that stays, not more than every six hours.
  [ $((now - last)) -ge 72000 ] || [ "$last" -gt "$now" ] || return 0
  case "$result" in
    "" | ok | running | stopped | drive) ;;
    *) [ $((now - $(date -d "${tried:-@0}" +%s 2>/dev/null || echo 0))) -ge 21600 ] || return 0 ;;
  esac
  backup_begin
  if ! backup_open "$(backup_get drive)"; then return 0; fi
  if [ ! -e "$place/$(backup_get folder)/config" ]; then
    result=gone
    backup_went gone "$(date -Is)"
  elif ! backup_reach quiet; then
    result=keyring
    backup_went keyring "$(date -Is)"
  else
    if backup_all; then
      backup_result
      if [ -n "$opened" ]; then
        backup_close
        [ -n "$opened" ] || notify "Your files are backed up" "You can pull \"$(backup_get label)\" out." || true
      fi
      return 0
    elif [ $? = 75 ]; then return 0; fi
    result=$(backup_was result)
  fi
  echo "$([ "$result" = damaged ] || echo "not backed up: ")$(backup_in_words "$result")"
  [ "$result" != stopped ] || return 0
  once "backup $result $(date +%F)" "$([ "$result" = damaged ] && echo "Your backup needs a look" || echo "Your files were not backed up")" "$(backup_in_words "$result" | sed 's/^./\u&/'). $(backup_advice "$result")" || true
}

# ── set up ──
backup_setup() {
  local want=${1:-} drives n i choice uuid label size free need id folder old had p w me
  local -a words=()
  [ -t 0 ] && [ -t 1 ] || die "backup setup asks a few questions: run it in a terminal"
  if [ -r "$backup_conf" ]; then
    echo "Backups go to \"$(backup_get label)\" already. Setting up again chooses another"
    echo "drive for the next ones; what is on the old one stays there."
    confirm no "Go on?"
  fi
  backup_begin
  drives=$(backup_drives)
  if [ -n "$want" ]; then
    drives=$(jq -c --arg w "${want%/}" 'select(.label == $w or .mount == $w or .path == $w)' <<<"$drives")
    [ -n "$drives" ] || die "\"$want\" is not a drive a backup can go to. (A part of this computer's own disk is not: the two break together.)"
  fi
  [ -n "$drives" ] || die "no drive is plugged in. Plug one in and try again. A stick or a disk will do, with more room than your files take"

  echo "This keeps a copy of your home folder, encrypted, on a drive of yours. Nothing on"
  echo "the drive is deleted; the backup gets a folder of its own there."
  echo
  n=$(wc -l <<<"$drives")
  i=0
  while IFS= read -r p; do
    i=$((i + 1))
    printf '  %s  %s (%s)\n' "$i" "$(jq -r .label <<<"$p")" "$(bignum "$(jq -r .size <<<"$p")")"
  done <<<"$drives"
  while :; do
    ask "Which drive?" "$([ "$n" != 1 ] || echo 1)"
    choice=$answer
    if [[ "$choice" =~ ^[0-9]{1,3}$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le "$n" ]; then break; fi
    echo "A number from 1 to $n."
  done
  p=$(sed -n "${choice}p" <<<"$drives")
  uuid=$(jq -r .uuid <<<"$p") label=$(jq -r .label <<<"$p")
  backup_open "$uuid" || die "\"$label\" could not be opened. Open it in Files once, then try again"

  # Room: what there is, and what is about to come.
  size=$(du -sx --block-size=1 --exclude=.cache --exclude=node_modules --exclude="$HOME/.local/share/Trash" --exclude="$HOME/.local/share/containers" \
    --exclude="$HOME/.local/share/Steam/steamapps/common" --exclude="$HOME/.ollama/models" -- "$HOME" 2>/dev/null | cut -f1 || true)
  free=$(df -P --block-size=1 "$place" | awk 'NR == 2 { print $4 }')
  need=${size:-0}
  echo
  echo "Your files take about $(bignum "$need"); \"$label\" has $(bignum "$free") free."
  if [ "$need" -gt "$free" ]; then
    echo "That is too little for all of it. A larger drive is better."
    confirm no "Try all the same?"
  fi
  w=$(backup_elsewhere)
  if [ -n "$w" ]; then
    echo "Not in the backup, because they are other disks or subvolumes:"
    echo "  ${w//$'\n'/$'\n'  }"
  fi

  [ ! -L "$place/$backup_folder" ] || die "\"$backup_folder\" on \"$label\" is only a link to another place. Nothing was changed"
  if ! mkdir -p "$place/$backup_folder" 2>/dev/null || [ ! -w "$place/$backup_folder" ]; then
    die "you may not write on \"$label\". To change that, once: sudo install -d -o $(id -un) $(printf '%q' "$place/$backup_folder")"
  fi

  # A backup that is there already: this person's, from before or from another
  # computer, or somebody else's.
  had=no
  for old in "$place/$backup_folder"/*/config; do
    [ -e "$old" ] || continue
    had=yes
  done
  if [ "$had" = yes ]; then
    echo
    echo "There is a backup on this drive already."
    echo "  1  go on with it: this computer adds to it (you need its phrase)"
    echo "  2  a new one beside it, with a phrase of its own"
    while :; do
      ask "Which?" ""
      case "$answer" in
        1 | 2) break ;;
        *) echo "1 or 2." ;;
      esac
    done
    if [ "$answer" = 1 ]; then
      backup_ask_phrase
      backup_find_mine || die "that phrase does not open a backup on this drive. Nothing was changed"
      folder=${repo#"$place"/}
      id=$(jq -r .id <<<"$(bk cat config --no-lock 2>/dev/null)")
    else
      had=no
    fi
  fi

  if [ "$had" = no ]; then
    phrase=$(backup_new_phrase)
    page_on
    echo "Your recovery phrase"
    echo
    i=0
    for w in $phrase; do i=$((i + 1)); printf '    %s  %s\n' "$i" "$w"; done
    echo
    echo "Write it on paper now, and keep the paper away from the drive. Whoever has"
    echo "both can read your files. Without the phrase nobody can: not you, not us."
    echo
    if ! read -rp "Written down? Enter goes on. " w; then page_off; die "nothing was changed"; fi
    # The page is cleared before it asks: from the paper, not from the screen.
    printf '\033[H\033[2J'
    echo "To be sure of the paper, three of the words. (Empty shows them again.)"
    echo
    read -ra words <<<"$phrase"
    for i in $(shuf -i 1-8 -n 3 --random-source=/dev/urandom | sort -n); do
      while :; do
        if ! read -rp "  Word $i: " w; then page_off; die "nothing was changed"; fi
        [ "$(tr '[:upper:]' '[:lower:]' <<<"${w// /}")" != "${words[i - 1]}" ] || break
        if [ -z "$w" ]; then
          printf '\n    %s\n\n' "$phrase"
          read -rp "  Enter goes on. " w || true
          printf '\033[H\033[2J'
        else
          echo "  That is not word $i."
        fi
      done
    done
    page_off
    folder="$backup_folder/$(shuf -r -n 1 --random-source=/dev/urandom "$backup_words")-$(shuf -i 100-999 -n 1)"
    repo="$place/$folder"
    [ ! -e "$repo" ] || die "there is a folder $repo already; try again"
    echo "Making the backup's folder on \"$label\"."
    if ! bk init --json >"$work/out" 2>"$work/err" || ! backup_no_name 2>"$work/err"; then
      die "the drive could not be written: $(backup_said)"
    fi
    id=$(jq -r 'select(.message_type == "initialized") | .id' "$work/out")
    chmod 1777 "$place/$backup_folder" 2>/dev/null || true
    [ -e "$place/$backup_folder/Read me.txt" ] || backup_readme >"$place/$backup_folder/Read me.txt" 2>/dev/null || true
  fi

  if [ -r "$backup_conf" ] && [ "$(backup_get repo)" != "$id" ]; then rm -f "$backup_state"; fi
  mkdir -p "${backup_conf%/*}"
  # "me": what this computer's backups are told apart by. Every Tlonix may be
  # called "tlonix", so a few letters come after the name.
  me=$(backup_get me)
  [ -n "$me" ] || me="$(uname -n)-$(shuf -r -n 4 -e {a..z} --random-source=/dev/urandom | paste -sd '')"
  if ! (
    umask 077
    jq -n --arg drive "$uuid" --arg label "$label" --arg folder "$folder" --arg repo "$id" \
      --arg me "$me" \
      '{drive: $drive, label: $label, folder: $folder, repo: $repo, me: $me}' >"$backup_conf.new"
  ) || ! mv -f "$backup_conf.new" "$backup_conf"; then
    die "your choice could not be written to $backup_conf"
  fi
  if backup_keep_phrase "$id"; then
    if have systemctl && systemctl --user start tlonix-backup.timer 2>/dev/null; then
      echo "From now on it runs by itself once a day, when \"$label\" is plugged in."
    fi
  else
    echo "Your keyring did not take the phrase, so it cannot run by itself. By hand,"
    echo "with the phrase each time: tlonix backup"
  fi
  echo "The first backup takes the longest. It can be stopped (Ctrl+C) and goes on later."
  if ! (confirm no "Back up now?" "Later, then: tlonix backup"); then backup_goodbye; return 0; fi
  if ! backup_all; then
    backup_trouble
  fi
  backup_result
  echo "To see that it is all there: tlonix backup list"
  backup_goodbye
}

# restic writes who made a key, and on which computer, readable beside it. So
# the key is made once more without either, and the first one goes.
backup_no_name() {
  local old new
  old=$(bk key list --json --no-lock | jq -r '.[0].id') &&
    bk key add --user tlonix --host tlonix --new-password-file /dev/fd/4 >/dev/null 4< <(printf '%s' "$phrase") &&
    new=$(bk key list --json --no-lock | jq -r --arg old "$old" '.[] | .id | select(. != $old)') &&
    bk --key-hint "$new" key remove "$old" >/dev/null
}

backup_readme() {
  cat <<'README'
These folders are backups made by Tlonix (https://tlonix.com), encrypted.
Do not change anything in them.

On a computer with Tlonix, with the phrase of eight words:

    tlonix backup restore --all

On any other computer: each folder is a repository of restic, a free program
(https://restic.net). The password is the phrase, in small letters, with one
space between the words:

    restic -r "THIS FOLDER" restore latest --target "A NEW FOLDER"

Without the phrase nobody can open them.
README
}

# The backup on this drive that $phrase opens, in $repo.
backup_find_mine() {
  local c code
  for c in "$place/$backup_folder"/*/config; do
    [ -r "$c" ] || continue
    repo=${c%/config}
    code=0
    bk cat config --no-lock >/dev/null 2>&1 || code=$?
    [ "$code" != 0 ] || return 0
  done
  repo=""
  return 1
}

# ── what there is ──
# One of the backups a line, newest first: {id, time, me, home, files, bytes}.
snaps=""
backup_snaps() {
  local code=0
  snaps=$(bk snapshots --json --no-lock 2>"$work/err") || code=$?
  [ "$code" != 12 ] || die "that phrase does not open the backup on this drive"
  [ "$code" = 0 ] || die "the backup could not be read: $(backup_said)"
  # (Sorted as moments: two of them may have been written in two time zones.)
  snaps=$(jq -c 'def moment: (.[:19] + "Z" | fromdateiso8601) as $t
      | if endswith("Z") then $t else (.[-5:-3] | tonumber * 3600) + (.[-2:] | tonumber * 60) as $o
        | if .[-6:-5] == "-" then $t + $o else $t - $o end end;
    sort_by(.time | moment) | reverse[]
    | {id, time, me: .hostname, home: ((.tags // [])[] | select(startswith("home=")) | .[5:]),
       paths, files: (.summary.total_files_processed // 0), bytes: (.summary.total_bytes_processed // 0)}' <<<"$snaps")
  [ -n "$snaps" ] || die "nothing has been backed up to this drive yet"
}

# The one meant: the newest of this computer, or up to a day, or by its name.
snap=""
backup_pick() { # what --from said
  local from=$1 mine until line t
  mine=$(jq -c --arg me "$(backup_get me)" 'select(.me == $me)' <<<"$snaps")
  if [ -z "$from" ]; then
    snap=$(head -1 <<<"${mine:-$snaps}")
    return 0
  fi
  [[ ! "$from" =~ ^[0-9a-f]{8,64}$ ]] || snap=$(jq -cs --arg id "$from" 'map(select(.id | startswith($id)))[0] // empty' <<<"$snaps")
  if [ -n "$snap" ]; then
    return 0
  elif until=$(date -d "$from" +%s 2>/dev/null); then
    # A day means until its end; a moment means that moment.
    [[ "$from" == *:* ]] || until=$(date -d "$(date -d "$from" +%F) 23:59:59" +%s)
    while IFS= read -r line; do
      t=$(date -d "$(jq -r .time <<<"$line")" +%s)
      if [ "$t" -le "$until" ]; then snap=$line; break; fi
    done <<<"${mine:-$snaps}"
  else
    die "--from takes a day such as 2026-12-20, or a name from: tlonix backup list"
  fi
  [ -n "$snap" ] || die "there is no backup from then (tlonix backup list)"
}

# FILE as the person means it: $rel is its place in the home folder, or, with
# $system=yes, in the whole computer (its description is in the backup too).
rel="" system=no
backup_inside() {
  local p other
  p=$(realpath -ms -- "$1")
  case "$p" in
    "$HOME") die "for the whole home folder: tlonix backup restore --all" ;;
    "$HOME"/*) rel=${p#"$HOME"/} ;;
    *)
      while IFS= read -r other; do
        case "$p" in "$other" | "$other"/*) rel=${p#/} system=yes; return 0 ;; esac
      done < <(backup_not_home <<<"$snaps")
      die "$p is not in your home folder"
      ;;
  esac
}

# What backups have besides the home folder: the computer's description.
backup_not_home() { jq -r '.home as $home | .paths[] | select(. != $home)' | sort -u; }
# The folder $rel is in, in a backup whose home folder is $1.
backup_root() { if [ "$system" = yes ]; then echo ""; else printf '%s' "$1"; fi; }

# Every backup that has $rel, newest first: {id, time, type, size, mtime}.
backup_versions() {
  local home all='[]' found
  while IFS= read -r home; do
    home=$(backup_root "$home")
    found=$(bk find --json --no-lock "$(plain_glob "$home/$rel")" 2>"$work/err") || die "the backup could not be read: $(backup_said)"
    all=$(jq -cs --arg p "$home/$rel" '.[0] + [.[1][] | .snapshot as $s | .matches[] | select(.path == $p) | {id: $s, type, size: (.size // 0), mtime}]' <<<"$all $found")
    [ "$system" = no ] || break
  done < <(jq -r .home <<<"$snaps" | sort -u)
  jq -cs --argjson v "$all" '.[] | . as $s | $v[] | select(.id == $s.id) | . + {time: $s.time, me: $s.me, home: $s.home}' <<<"$snaps"
}

backup_moment() { date -d "$1" '+%Y-%m-%d %H:%M'; }

backup_list() {
  local line versions me several w last=""
  backup_begin
  backup_reach
  backup_snaps
  me=$(backup_get me)
  if [ $# -eq 0 ]; then
    several=$(jq -r .me <<<"$snaps" | sort -u | wc -l)
    while IFS= read -r line; do
      printf '%s  %s  %s, %s%s\n' "$(jq -r '.id[:8]' <<<"$line")" "$(backup_moment "$(jq -r .time <<<"$line")")" \
        "$(count_of "$(jq -r .files <<<"$line")" file)" "$(bignum "$(jq -r .bytes <<<"$line")")" \
        "$([ "$several" = 1 ] || { [ "$(jq -r .me <<<"$line")" = "$me" ] && echo ", this computer" || echo ", $(jq -r .me <<<"$line")"; })"
    done <<<"$snaps"
    echo "One file or folder back: tlonix backup restore FILE --from DATE"
    return 0
  fi
  backup_inside "$1"
  versions=$(backup_versions)
  [ -n "$versions" ] || die "no backup has $1"
  # The same version in many backups is said once, with the newest of them.
  while IFS= read -r line; do
    w=$(jq -r '"\(.type) \(.size) \(.mtime)"' <<<"$line")
    [ "$w" != "$last" ] || continue
    last=$w
    if [ "$(jq -r .type <<<"$line")" = file ]; then
      printf '%s  %s  changed %s, %s\n' "$(jq -r '.id[:8]' <<<"$line")" "$(backup_moment "$(jq -r .time <<<"$line")")" \
        "$(backup_moment "$(jq -r .mtime <<<"$line")")" "$(bignum "$(jq -r .size <<<"$line")")"
    else
      printf '%s  %s  a folder\n' "$(jq -r '.id[:8]' <<<"$line")" "$(backup_moment "$(jq -r .time <<<"$line")")"
    fi
  done <<<"$versions"
}

# ── restore ──
# Brings FOLDER of a backup into $1, which is new or holds what came over
# before. Nothing of the person's is there, so nothing can be written over.
# What came over before is read again (--overwrite always), and not believed by
# its size and date: a restic that lost its drive leaves files with the right
# size and the right date, and holes in them.
#
# What a failing drive gives back in part goes into a folder that says so, and
# the rest comes: with the computer gone, that rest is all there is. $bad: how
# many, $half: that folder.
bad=0 half=""
backup_fetch() { # into, id:folder, more of restic's arguments
  local into=$1 what=$2 end=0 p to
  shift 2
  local -a part=()
  local -A seen=()
  bad=0
  (umask 077 && mkdir -p -- "$into") || die "$into could not be made"
  bk restore "$what" --target "$into" --overwrite always --no-lock --json "$@" 2>"$work/err" | backup_progress "$work/out" || part=("${PIPESTATUS[@]}")
  end=${part[0]:-0}
  [ "$end" != 0 ] || return 0
  if [ ! -r "$repo/config" ]; then
    die "the drive went away in the middle. Nothing in your home folder has changed. Plug it in again; the same command goes on from there. (What came over is in $into)"
  fi
  # (Where there is no room, the drive is not to blame; and without its last
  # line restic did not get to the end.)
  if grep -qi 'no space left' "$work/err"; then die "this disk is full. Nothing in your home folder has changed. (What came over is in $into)"; fi
  half=$(backup_beside "$([ "$into" = "${into%/.tlonix-restore-*}" ] && echo "$into" || echo "${into%/*}")/Not whole" "$(date '+%Y-%m-%d %H.%M')")
  if grep -q '"message_type":"summary"' "$work/out"; then
    while IFS= read -r -d '' p; do
      p=${p#/}
      [ -n "$p" ] && [ -z "${seen[$p]:-}" ] || continue
      seen[$p]=1 bad=$((bad + 1))
      [ "$bad" != 1 ] || echo "The drive did not give these back whole:"
      [ "$bad" -gt 20 ] || printf '  %s\n' "$p"
      if [ -f "$into/$p" ] && [ ! -L "$into/$p" ]; then
        to="$half/$p"
        { mkdir -p -- "$(dirname -- "$to")" && backup_move "$into/$p" "$to"; } || die "$into/$p is not whole, and could not be put aside. Nothing in your home folder has changed"
      fi
    done < <(jq -R --raw-output0 'fromjson? | select(.message_type == "error") | .item // empty' "$work/err")
  fi
  [ "$bad" != 0 ] || die "not everything could be brought back, and nothing in your home folder has changed: $(backup_said). (What came over is in $into)"
  [ "$bad" -le 20 ] || echo "  and $((bad - 20)) more"
  [ ! -d "$half" ] || echo "What there was of them is in $half"
  echo "An earlier backup may still have them whole (tlonix backup list FILE)."
}

# Moves what is there to a place that is free. (A folder that a program made
# read-only cannot be moved, nor anything in it, before it is opened.)
backup_move() {
  local from=$1 to=$2 dir dirmode="" mode="" end=0
  dir=$(dirname -- "$from")
  if [ ! -w "$dir" ]; then dirmode=$(stat -c %a -- "$dir") && chmod u+w -- "$dir" || return 1; fi
  if [ -d "$from" ] && [ ! -L "$from" ] && [ ! -w "$from" ]; then mode=$(stat -c %a -- "$from") && chmod u+w -- "$from" || return 1; fi
  # (-n: should something have taken the name meanwhile, that stays.)
  mv -nT -- "$from" "$to" || end=1
  if [ -e "$from" ] || [ -L "$from" ]; then end=1 to=$from; fi
  [ -z "$mode" ] || chmod "$mode" -- "$to"
  [ -z "$dirmode" ] || chmod "$dirmode" -- "$dir"
  return "$end"
}

# Our own folder of things made ready, and no other, is taken away. (Folders a
# program made read-only are opened first; files are left as they are, since
# they are the same files as the ones now in place.)
backup_clear() {
  case "${1##*/}" in .tlonix-restore-?*) ;; *) return 0 ;; esac
  find "$1" -type d ! -perm -u=rwx -exec chmod u+rwx {} \; 2>/dev/null || true
  rm -rf -- "$1"
}

# "report.odt" -> "report (2026-12-20 14.02).odt", and on until it is free.
backup_beside() {
  local p=$1 when=$2 dir base ext="" name n=1
  dir=$(dirname -- "$p") base=$(basename -- "$p")
  if [[ "$base" == ?*.* ]] && [ ! -d "$p" ]; then ext=".${base##*.}" base=${base%.*}; fi
  name="$dir/$base ($when)$ext"
  while [ -e "$name" ] || [ -L "$name" ]; do n=$((n + 1)); name="$dir/$base ($when, $n)$ext"; done
  printf '%s' "$name"
}

backup_restore_one() { # FILE from to
  local file=$1 from=$2 to=$3 versions one stage dest when at name home dir
  backup_inside "$file"
  [ "$system" = no ] || [ -n "$to" ] || die "that belongs to the system. Say where to put it: --to FOLDER"
  versions=$(backup_versions)
  [ -n "$versions" ] || die "no backup has $file"
  if [ -n "$from" ]; then
    backup_pick "$from"
    one=$(jq -cs --arg id "$(jq -r .id <<<"$snap")" 'map(select(.id == $id))[0] // empty' <<<"$versions")
    [ -n "$one" ] || die "the backup from $(backup_moment "$(jq -r .time <<<"$snap")") does not have it (tlonix backup list $(printf '%q' "$file"))"
  else
    one=$(jq -cs --arg me "$(backup_get me)" '(map(select(.me == $me)) + .)[0]' <<<"$versions")
  fi
  at=$(jq -r .time <<<"$one")
  when=$(date -d "$at" '+%Y-%m-%d %H.%M')
  name=$(basename -- "$rel")
  if [ -n "$to" ]; then
    mkdir -p -- "$to" || die "$to could not be made"
    to=$(realpath -- "$to")
    dest="$to/$name"
  else
    dest="$HOME/$rel"
  fi
  if [ -e "$dest" ] || [ -L "$dest" ]; then dest=$(backup_beside "$dest" "$when"); fi
  # (On the disk it is for, so that the last step is a change of name.)
  stage="${to:-$HOME}/.tlonix-restore-$(jq -r '.id[:8]' <<<"$one")-$(printf '%s' "$rel" | sha256sum | cut -c1-8)"
  home=$(backup_root "$(jq -r .home <<<"$one")")
  dir=$(dirname -- "$home/$rel")
  backup_fetch "$stage" "$(jq -r .id <<<"$one"):$dir" --include "/$(plain_glob "$name")"
  if [ ! -e "$stage/$name" ] && [ ! -L "$stage/$name" ]; then
    backup_clear "$stage"
    die "it did not come over. Nothing has changed"
  fi
  mkdir -p -- "$(dirname -- "$dest")" || die "$(dirname -- "$dest") could not be made. It is in $stage"
  backup_move "$stage/$name" "$dest" || die "it could not be put in place. It is in $stage"
  backup_clear "$stage"
  echo "Back, as it was on $(backup_moment "$at"): $dest"
  [ "$bad" = 0 ]
}

# From $1 into $2: what is missing there is put in place, all of it or, where
# the disk is full, as far as it goes; what is there stays.
backup_merge() {
  # As links to the same files, which takes no room and no time; what is on
  # another disk is copied.
  cp -a --link --update=none -- "$1/." "$2/" 2>/dev/null || cp -a --update=none -- "$1/." "$2/"
}

backup_restore_all() { # from to which yes
  local from=$1 to=$2 which=$3 yes=$4 home id at bytes free stage rel p n=0 aside left=0
  local -a differ=() both=()
  if [ -z "$from" ] && [ -z "$(jq -c --arg me "$(backup_get me)" 'select(.me == $me)' <<<"$snaps")" ] && [ "$(jq -r .me <<<"$snaps" | sort -u | wc -l)" -gt 1 ]; then
    echo "More than one computer is in this backup. The newest of each:"
    jq -rs 'group_by(.me)[] | .[0] | "  \(.id[:8])  \(.time[:16] | sub("T"; " "))  \(.me)"' <<<"$snaps"
    [ -t 0 ] || die "say which: --from NAME"
    ask "Which one? (its first word)" ""
    from=$answer
    [[ "$from" =~ ^[0-9a-f]{8}$ ]] || die "that is not one of them. Nothing has changed"
  fi
  backup_pick "$from"
  id=$(jq -r .id <<<"$snap") home=$(jq -r .home <<<"$snap") at=$(jq -r .time <<<"$snap") bytes=$(jq -r .bytes <<<"$snap")

  if [ -n "$to" ]; then
    [ ! -e "$to" ] || [ -z "$(ls -A -- "$to" 2>/dev/null)" ] || die "$to is not empty. Name a new folder"
    mkdir -p -- "$to" || die "$to could not be made"
    stage=$(realpath -- "$to")
  else
    stage="$HOME/.tlonix-restore-${id:0:8}"
  fi
  free=$(df -P --block-size=1 "$(dirname -- "$stage")" | awk 'NR == 2 { print $4 }')
  if [ ! -d "$stage" ] || [ -n "$to" ]; then
    [ "$bytes" -lt "$free" ] || die "that is $(bignum "$bytes"), and there is $(bignum "$free") free here. Nothing has changed"
  fi
  echo "The backup from $(backup_moment "$at"): $(count_of "$(jq -r .files <<<"$snap")" file), $(bignum "$bytes")."
  if [ -n "$to" ]; then
    backup_fetch "$stage" "$id:$home"
    if [ "$bad" = 0 ]; then echo "It is all in $stage"; else echo "The rest is in $stage"; fi
    [ "$bad" = 0 ] || return 1
    return 0
  fi
  echo "It is brought to this disk first; your home folder changes only at the end."
  confirm "$yes" "Bring it back?" "Nothing has changed."
  backup_fetch "$stage" "$id:$home"

  # What is here already, and not the same.
  while IFS= read -r -d '' rel; do
    p="$HOME/$rel"
    if [ ! -e "$p" ] && [ ! -L "$p" ]; then n=$((n + 1)); continue; fi
    if [ "$p" -ef "$stage/$rel" ] && [ ! -L "$p" ]; then continue; fi
    if [ -L "$stage/$rel" ]; then
      if [ -L "$p" ] && [ "$(readlink -- "$p")" = "$(readlink -- "$stage/$rel")" ]; then continue; fi
    elif [ -d "$stage/$rel" ]; then
      # A folder in both is no quarrel; its files come by themselves.
      if [ -d "$p" ] && [ ! -L "$p" ]; then both+=("$rel"); continue; fi
    elif [ -f "$p" ] && [ ! -L "$p" ] && [ -f "$stage/$rel" ] && cmp -s -- "$p" "$stage/$rel"; then continue; fi
    differ+=("$rel")
  done < <(find "$stage" -mindepth 1 -printf '%P\0')

  if [ "${#differ[@]}" -gt 0 ]; then
    if [ -z "$which" ] && [ -t 0 ] && [ "$yes" = no ]; then
      echo "$(count_of "${#differ[@]}" file) here and in the backup are not the same:"
      printf '  ~/%s\n' "${differ[@]:0:8}"
      [ "${#differ[@]}" -le 8 ] || echo "  and $((${#differ[@]} - 8)) more"
      echo "  1  the ones here stay"
      echo "  2  the backup's; the ones here are kept in a folder of their own"
      echo "     (on a new computer this gives you your settings back)"
      while :; do
        ask "Which?" ""
        case "$answer" in
          1) which=keep; break ;;
          2) which=replace; break ;;
          *) echo "1 or 2." ;;
        esac
      done
    fi
    if [ "$which" = replace ]; then
      aside=$(backup_beside "$HOME/Before the restore" "$(date '+%Y-%m-%d %H.%M')")
      for rel in "${differ[@]}"; do
        # (Under a folder that went aside whole, it is there already.)
        [ -e "$HOME/$rel" ] || [ -L "$HOME/$rel" ] || continue
        if ! { mkdir -p -- "$aside/$(dirname -- "$rel")" && backup_move "$HOME/$rel" "$aside/$rel"; }; then
          die "$HOME/$rel could not be put aside. What was moved is in $aside, the backup's files in $stage"
        fi
      done
    else
      # A folder where there is a file by now, or the other way round: the
      # backup's gets its date and stands beside.
      for rel in "${differ[@]}"; do
        [ -e "$stage/$rel" ] || continue
        if [ -d "$stage/$rel" ] && [ ! -L "$stage/$rel" ]; then :
        elif [ -d "$HOME/$rel" ] && [ ! -L "$HOME/$rel" ]; then :
        else continue; fi
        backup_move "$stage/$rel" "$(backup_beside "$HOME/$rel" "$(date -d "$at" '+%Y-%m-%d %H.%M')")" || die "$rel could not be put in place. It is in $stage"
      done
    fi
  fi
  # Who may look into a folder that is here already stays as it is here.
  chmod --reference="$HOME" -- "$stage"
  if [ "$which" != replace ]; then
    for rel in "${both[@]}"; do
      # (One that was moved beside, with the folder it is in, is not there.)
      [ ! -d "$stage/$rel" ] || chmod --reference="$HOME/$rel" -- "$stage/$rel"
    done
  fi
  # From here on its files are the ones in the home folder too. Under another
  # name, so that the same command, given again, does not bring the backup into
  # them.
  p="$stage-$(date +%s)"
  mv -T -- "$stage" "$p" || die "$stage could not be renamed. Nothing in your home folder has changed"
  stage=$p
  if ! backup_merge "$stage" "$HOME" 2>"$work/err"; then
    die "not everything could be put in place: $(tail -1 "$work/err"). Nothing was written over; all of the backup is in $stage"
  fi
  # Only when each file is in its place, or is one that was to stay, does the
  # folder it came through go.
  while IFS= read -r -d '' rel; do
    [ -e "$HOME/$rel" ] || [ -L "$HOME/$rel" ] || left=$((left + 1))
  done < <(find "$stage" -mindepth 1 -printf '%P\0')
  [ "$left" = 0 ] || die "$(count_of "$left" file) could not be put in place. All of the backup is in $stage"
  backup_clear "$stage"
  echo "Back in your home folder: $n files and folders."
  if [ "${#differ[@]}" -gt 0 ]; then
    if [ "$which" = replace ]; then
      echo "What was here and differed is in $aside"
    else
      echo "$(count_of "${#differ[@]}" file) that differed stayed as they are here. (The backup's: --replace, or --to FOLDER.)"
    fi
  fi
  while IFS= read -r p; do
    echo "The description of that computer is in the backup too: tlonix backup restore $(printf '%q' "$p") --to FOLDER"
  done < <(backup_not_home <<<"$snap")
  echo "Restart now, before you change a setting: programs that are open write their old settings back."
  if [ ! -r "$backup_conf" ]; then echo "To go on backing up to this drive: tlonix backup setup"; fi
  [ "$bad" = 0 ]
}

# The drive and the phrase, on a computer that knows neither.
backup_reach_new() {
  local drives p c n=0 want=""
  drives=$(backup_drives)
  while IFS= read -r p; do
    [ -n "$p" ] || continue
    if ! backup_open "$(jq -r .uuid <<<"$p")"; then continue; fi
    for c in "$place/$backup_folder"/*/config; do
      [ -e "$c" ] || continue
      [ -r "$c" ] || die "the backup on \"$(jq -r .label <<<"$p")\" belongs to another user number. To make it yours: sudo chown -R $(id -un) $(printf '%q' "${c%/*}")"
      want=$place
    done
    [ -z "$want" ] || break
    backup_close
  done <<<"$drives"
  [ -n "$want" ] || die "no drive with a backup is here. Plug it in, open it in Files once if it is locked, and try again"
  place=$want
  backup_ask_phrase
  backup_find_mine || die "that phrase does not open a backup on this drive"
}

backup_restore() {
  local file="" all=no from="" to="" which="" yes=no other=no
  while [ $# -gt 0 ]; do
    case "$1" in
      --all) all=yes ;;
      --from | --to)
        [ $# -ge 2 ] || die "$1 needs something after it (see: tlonix backup --help)"
        if [ "$1" = --from ]; then from=$2; else to=$2; fi
        shift
        ;;
      --keep) which=keep ;;
      --replace) which=replace ;;
      --other) other=yes ;;
      -y | --yes) yes=yes ;;
      --) shift; [ $# -le 1 ] || die "one file or folder at a time"; file=${1:-}; break ;;
      -*) die "restore: unknown option '$1' (see: tlonix backup --help)" ;;
      *) [ -z "$file" ] || die "one file or folder at a time"; file=$1 ;;
    esac
    shift
  done
  if [ "$all" = yes ]; then [ -z "$file" ] || die "either a file, or --all"; else [ -n "$file" ] || die "which file or folder? For everything: tlonix backup restore --all"; fi
  backup_begin
  if [ -r "$backup_conf" ] && [ "$other" = no ]; then backup_reach; else backup_reach_new; fi
  backup_snaps
  if [ "$all" = yes ]; then backup_restore_all "$from" "$to" "$which" "$yes"; else backup_restore_one "$file" "$from" "$to"; fi
}

# ── the rest ──
backup_status() {
  local there=no here="" good result elsewhere
  if [ ! -r "$backup_conf" ]; then
    if [ "${1:-}" = --json ]; then jq -n '{setUp: false}'; return 0; fi
    echo "No backup is set up. A drive and a few minutes: tlonix backup setup"
    return 0
  fi
  [ ! -e "$backup_disks/$(backup_get drive)" ] || there=yes
  elsewhere=$(backup_elsewhere)
  if [ "${1:-}" = --json ]; then
    jq -n --slurpfile c "$backup_conf" --slurpfile s <(cat "$backup_state" 2>/dev/null || echo '{}') --arg there "$there" --arg e "$elsewhere" \
      '{setUp: true, drive: $c[0].label, driveHere: ($there == "yes"), last: ($s[0].good // null), result: ($s[0].result // null),
        files: ($s[0].files // null), bytes: ($s[0].bytes // null), notRead: ($s[0].unread // []), notIn: ($e | split("\n") | map(select(. != "")))}'
    return 0
  fi
  good=$(backup_was good) result=$(backup_was result)
  echo "Drive:   $(backup_get label) ($([ "$there" = yes ] && echo here || echo "not plugged in"))"
  if [ -n "$good" ]; then
    echo "Last:    $(moment "$good"), $(count_of "$(backup_was files)" file), $(bignum "$(backup_was bytes)")"
  else
    echo "Last:    none yet"
  fi
  case "$result" in
    "" | ok) ;;
    running)
      if (exec 8>"$backup_state.lock" && flock -n 8); then
        echo "Since:   one broke off ($(moment "$(backup_was tried)")); the next goes on from there"
      else
        echo "Now:     one is at work"
      fi
      ;;
    *) echo "Since:   $(backup_in_words "$result") ($(moment "$(backup_was tried)")). $(backup_advice "$result")" ;;
  esac
  here=$(jq -r '.unread // [] | length' "$backup_state" 2>/dev/null || echo 0)
  if [ "${here:-0}" != 0 ]; then
    echo "Not in it, because you may not read it:"
    jq -r '.unread[:10][] | "  " + .' "$backup_state"
  fi
  if [ -n "$elsewhere" ]; then
    echo "Not in it, because it is another disk or subvolume:"
    echo "  ${elsewhere//$'\n'/$'\n'  }"
  fi
}

backup_check() {
  local end=0 why
  backup_begin
  backup_reach
  echo "Reading everything on the drive back. That takes as long as the drive is slow."
  bk check --read-data --quiet >"$work/out" 2>"$work/err" || end=$?
  if [ "$end" = 0 ]; then
    backup_note 'if .result == "damaged" then .result = "ok" else . end'
    echo "All of it is there and whole."
    return 0
  fi
  why=$(backup_why_check "$end")
  [ "$why" != damaged ] || backup_went damaged
  die "$(backup_in_words "$why"). $(backup_advice "$why")"
}

backup_phrase() {
  local w i=0
  backup_ready
  [ -t 0 ] && [ -t 1 ] || die "the phrase is only shown in a terminal"
  backup_kept_phrase "$(backup_get repo)" || die "your keyring does not have the phrase, or is closed. Nobody else has it"
  trap page_off EXIT
  trap 'exit 130' INT
  page_on
  echo "Your recovery phrase, for the backup on \"$(backup_get label)\""
  echo
  for w in $phrase; do i=$((i + 1)); printf '    %s  %s\n' "$i" "$w"; done
  echo
  read -rp "Enter closes this page. " w || true
  page_off
}

backup_off() {
  local yes=no
  case "${1:-}" in "") ;; -y | --yes) yes=yes ;; *) die "off takes only --yes" ;; esac
  backup_ready
  echo "Backups stop, and this computer forgets the phrase. What is on \"$(backup_get label)\""
  echo "stays there; to open it you need the phrase on your paper. (To see it once"
  echo "more first: tlonix backup phrase)"
  confirm "$yes" "Stop?"
  timeout 60 secret-tool clear service tlonix-backup backup "$(backup_get repo)" 2>/dev/null || true
  rm -f "$backup_conf" "$backup_state"
  if have systemctl; then systemctl --user stop tlonix-backup.timer 2>/dev/null || true; fi
  echo "Stopped."
}

doctor_backup() {
  local good days result
  if [ ! -r "$backup_conf" ]; then
    warn "your files have no backup (a drive and a few minutes: tlonix backup setup)"
    return 0
  fi
  good=$(backup_was good) result=$(backup_was result)
  if [ -z "$good" ]; then warn "a backup is set up, and none has been made yet: tlonix backup"; return 0; fi
  days=$((($(date +%s) - $(date -d "$good" +%s)) / 86400))
  if [ "$result" = damaged ]; then warn "backup: $(backup_in_words damaged). $(backup_advice damaged)"
  elif [ "$days" -ge 14 ]; then warn "the last backup of your files is $days days old: plug in \"$(backup_get label)\""
  else ok "your files are backed up: $(moment "$good"), on \"$(backup_get label)\""; fi
}

cmd_backup() {
  local sub=${1:-now}
  if [ $# -gt 0 ]; then shift; fi
  case "${1:-}" in -h | --help) help_backup; return 0 ;; esac
  case "$sub" in
    -h | --help | help) help_backup; return 0 ;;
    list) [ $# -le 1 ] || die "one file or folder at a time" ;;
    setup) [ $# -le 1 ] || die "one drive at a time" ;;
    status) [ "${1:---json}" = --json ] && [ $# -le 1 ] || die "status takes only --json" ;;
    now | check | phrase | --by-itself)
      # (Nor the phrase, which others on this computer could read there.)
      [ $# -eq 0 ] || die "backup $sub takes nothing after it$([ "$sub" != phrase ] || echo "; the phrase is never written on the command line")"
      ;;
  esac
  case "$sub" in
    now) if [ ! -r "$backup_conf" ]; then backup_status; echo "What it does: tlonix backup --help"; else backup_now; fi ;;
    setup) backup_setup "$@" ;;
    status) backup_status "$@" ;;
    list) backup_list "$@" ;;
    restore) backup_restore "$@" ;;
    check) backup_check ;;
    phrase) backup_phrase ;;
    off) backup_off "$@" ;;
    --by-itself) backup_by_itself ;;
    *) die "backup: unknown '$sub' (see: tlonix backup --help)" ;;
  esac
}
