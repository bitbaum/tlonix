# ── try: a program without installing it ────────────────────────────────────
# It comes from the same nixpkgs the system is built from, so what is here
# already is not downloaded again, and it is the version one would get.
apps_file="${TLONIX_APPS:-@apps@}"

help_try() {
  cat <<'HELP'
Usage: tlonix try PROGRAM [--clean] [--yes] [-- arguments for it]

Uses a program without installing it: blender, gimp, ffmpeg, any of the
hundred thousand in nixpkgs. A program with a window opens; a command is there
in this terminal until you type exit. Afterwards it is not in your menu and not
part of your system. What was downloaded is cleared away with the old versions
of the system.

It says first what it is and how much it has to download, and asks when that is
more than 200 MB, when the program is closed, or when this computer would have
to build it. One question, about all of it (--yes answers it).

What the program writes into your home folder stays, as always. --clean gives it
an empty home folder instead, which is thrown away when it ends: it does not
find your files there, and leaves nothing of its own.

  tlonix try blender
  tlonix try yt-dlp -- --version
  tlonix try gimp --clean

To keep one: tlonix virgil install PROGRAM
HELP
}

# "Blender", "blender" or the name of its command: the package it is in.
try_package() {
  local attr
  attr=$(jq -r --arg n "${1,,}" '[.apps[] | select(.attr != null) | select((.name | ascii_downcase) == $n or .attr == $n or .command == $n or .id == $n)][0].attr // empty' "$apps_file" 2>/dev/null || true)
  echo "${attr:-$1}"
}

try_about() {
  nix eval --json "nixpkgs#$1.meta" --apply 'm: { what = m.description or ""; main = m.mainProgram or null; closed = m.unfree or false; broken = m.broken or false; }' 2>/dev/null
}

cmd_try() {
  local want="" clean="" yes="" package about name closed plan size main out home rc
  while [ $# -gt 0 ]; do
    case "$1" in
      --clean) clean=1; shift ;;
      -y | --yes) yes=1; shift ;;
      --) shift; break ;;
      -*) if is_help "$1"; then help_try; return 0; fi; die "try: unknown option '$1'" ;;
      *) [ -z "$want" ] || die "try takes one program (arguments for it come after --)"; want=$1; shift ;;
    esac
  done
  [ -n "$want" ] || die "try what? For example: tlonix try blender"
  package=$(try_package "$want")
  # (A name and nothing else: it becomes part of what nix is asked.)
  [[ "$package" =~ ^[A-Za-z0-9_][A-Za-z0-9_.+-]*$ ]] || die "'$want' is not the name of a program"
  # KDE's programs are a set of their own there: kcalc is kdePackages.kcalc.
  about=$(try_about "$package") || { about=$(try_about "kdePackages.$package") && package=kdePackages.$package; } ||
    die "there is no program called '$want' in nixpkgs. Ask for what it should do: tlonix ask which program can …"
  [ "$(jq -r .broken <<<"$about")" = false ] || die "$want is marked as broken in this version of nixpkgs."
  name=${package#kdePackages.} closed=$(jq -r .closed <<<"$about") main=$(jq -r '.main // empty' <<<"$about")
  printf '%s: %s\n' "$name" "$(jq -r .what <<<"$about")" >&2

  # Everything there is to know comes first, and then one question about all of it.
  local -a impure=() ask=()
  if [ "$closed" = true ]; then
    echo "It is a closed program: nobody but its maker can look into it." >&2
    ask+=("a closed program")
    export NIXPKGS_ALLOW_UNFREE=1
    impure=(--impure)
  fi

  plan=$(nix build --dry-run --no-link "${impure[@]}" "nixpkgs#$package" 2>&1) || die "$want cannot be had for this computer: $(tail -1 <<<"$plan")"
  if grep -q 'will be built' <<<"$plan"; then
    echo "It is not ready made: this computer has to build it, which can take minutes or hours." >&2
    ask+=("something to be built")
  fi
  size=$(sed -n 's/.*(\([0-9.]* [KMGT]iB\) download.*/\1/p' <<<"$plan" | tail -1)
  if [ -z "$size" ]; then
    echo "Everything it needs is here already." >&2
  else
    echo "To download: $size." >&2
    if awk -v s="$size" 'BEGIN { split(s, p, " "); f["KiB"] = 1 / 1024; f["MiB"] = 1; f["GiB"] = 1024; f["TiB"] = 1048576; exit !(p[1] * f[p[2]] > 200) }'; then
      ask+=("$size")
    fi
  fi
  if [ ${#ask[@]} -gt 0 ]; then try_yes "$yes" "${ask[@]}"; fi
  out=$(nix build --no-link --print-out-paths "${impure[@]}" "nixpkgs#$package") || die "$want did not arrive. Again, and it goes on where it was."

  # The one with programs in it, of the parts a package can have.
  out=$(while IFS= read -r p; do if [ -d "$p/bin" ]; then echo "$p"; fi; done <<<"$out" | head -1)
  [ -n "$out" ] || die "$want is a package without a program to start. For a project: tlonix env $package"
  if [ -z "$main" ] || [ ! -x "$out/bin/$main" ]; then
    main=$(find "$out/bin" -mindepth 1 -maxdepth 1 ! -name '.*' -printf '%f\n' | sort | { grep -xF "$want" || true; })
    [ -n "$main" ] || main=$(find "$out/bin" -mindepth 1 -maxdepth 1 ! -name '.*' -printf '%f\n' | sort | head -1)
  fi

  rc=0
  if [ -n "$clean" ]; then
    home=$(mktemp -d "${TMPDIR:-/tmp}/tlonix-try.XXXXXXXX")
    # shellcheck disable=SC2064 # (this folder, not a later one)
    trap "rm -rf -- '$home'" EXIT
    unset XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME XDG_STATE_HOME
    export HOME=$home
  fi
  export PATH="$out/bin:$PATH" TLONIX_TRYING="$package"
  if [ $# -gt 0 ]; then
    "$out/bin/$main" "$@" || rc=$?
  elif [ -n "$(find -L "$out/share/applications" -maxdepth 1 -name '*.desktop' -print -quit 2>/dev/null)" ]; then # (compgen is not in every bash)
    echo "It ends when you close it." >&2
    "$out/bin/$main" || rc=$?
  elif [ -t 0 ]; then
    echo "'$main' is here in this terminal now. Type exit, and it is gone." >&2
    "${SHELL:-bash}" || true
  else
    die "say what $main should do: tlonix try $want -- …"
  fi
  echo "Gone again. To keep it: tlonix virgil install $package" >&2
  return "$rc"
}

# try_yes "$yes" WHAT...: go on only after a yes to all of it. (Virgil shows
# what stands between "that is" and ". Pass --yes" as it is: guide/server.)
try_yes() {
  local answer="" all
  [ -z "$1" ] || return 0
  shift
  all=$1
  while [ $# -gt 1 ]; do
    shift
    if [ $# -gt 1 ]; then all+=", $1"; else all+=", and $1"; fi
  done
  [ -t 0 ] || die "nothing was started: that is $all. Pass --yes to say yes to it."
  printf 'Go on? [y/N] ' >&2
  read -r answer || true
  case "${answer,,}" in y | yes) ;; *) echo "Nothing was started." >&2; exit 1 ;; esac
}
