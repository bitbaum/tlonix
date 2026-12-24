# ── env and new: a project's own tools ──────────────────────────────────────
# What is written is a shell.nix and not a flake. In a git repository a flake
# is not seen until git knows the file, and outside one its whole folder is
# copied at every change. The pin is the machine's own nixpkgs, by commit and
# hash: whoever has that hash in the store, as this computer has, fetches
# nothing for it, and another computer gets the same.
kinds_file="${TLONIX_KINDS:-@kinds@}"
postgres_part="@postgres@"

help_env() {
  cat <<'HELP'
Usage: tlonix env [kind or package...] [--yes]
       tlonix env --list

Gives the project in this folder its own tools: they are there when you enter
the folder and gone when you leave. Nothing is installed on the system.

With no name it looks at what is here (package.json, pyproject.toml,
Cargo.toml, go.mod, ...). By name, one or more, also names of packages:

  tlonix env node
  tlonix env python postgres
  tlonix env go ffmpeg

It shows two small files, shell.nix and .envrc, and writes them when you say
yes (--yes says it for you). It never writes over a file that is there. To add
a tool later, put its name into the list in shell.nix.

To undo it: delete shell.nix, .envrc and the folder .direnv.
HELP
}

help_new() {
  cat <<'HELP'
Usage: tlonix new NAME [kind or package...] [--yes]

Starts a project: a folder NAME where you are, with git in it, and with its
own tools if you name a kind (see: tlonix env --list).

  tlonix new shop web postgres

It shows what it will make and asks first. To undo it, delete the folder.
HELP
}

list_kinds() {
  jq -r '.kinds | to_entries[] | "  \(.key + "         " | .[0:9]) \(.value.about)"' "$kinds_file"
}

# The kind a word means, or nothing.
kind_named() {
  jq -r --arg k "${1,,}" '(.aliases[$k] // $k) as $n | if .kinds[$n] then $n else empty end' "$kinds_file"
}

# This machine's nixpkgs as its flake.lock pins it: "<commit> <hash> <day>".
machine_pin() {
  [ -r "$flake_dir/flake.lock" ] || return 0
  jq -r '
    .nodes as $n | .nodes[.root].inputs.nixpkgs
    | select(type == "string") | $n[.].locked
    | select(.type == "github" and (.owner | ascii_downcase) == "nixos" and .repo == "nixpkgs")
    | select(((.rev // "") | test("^[0-9a-f]{40}$")) and ((.narHash // "") | test("^sha256-[A-Za-z0-9+/]{43}=$")))
    | "\(.rev) \(.narHash) \((.lastModified // 0) | strftime("%Y-%m-%d"))"
  ' "$flake_dir/flake.lock" 2>/dev/null || true
}

# The Nix expression for the package set, as it stands in shell.nix.
pkgs_expr() {
  local rev hash day
  read -r rev hash day <<<"$(machine_pin)"
  if [ -n "$rev" ]; then
    cat <<NIX
  # The packages as of $day: the same on every computer.
  pkgs ? import (fetchTarball {
    url = "https://github.com/NixOS/nixpkgs/archive/$rev.tar.gz";
    sha256 = "$hash";
  }) { },
NIX
  else
    cat <<'NIX'
  # The packages of the computer it is opened on.
  pkgs ? import <nixpkgs> { },
NIX
  fi
}

# ask_pkgs <expression over pkgs>: a word about a package, or nothing.
ask_pkgs() {
  nix-instantiate --eval --json --strict -E "({ $(pkgs_expr) }: $1) { }" 2>/dev/null | jq -r . 2>/dev/null || true
}

# open, closed, missing, broken (it is there, and cannot be used as it is), or
# unknown: Nix could not look, which is not the same as "there is none".
package_state() {
  local said
  said=$(ask_pkgs "let p = pkgs.lib.attrByPath (pkgs.lib.splitString \".\" \"$1\") null pkgs; is = builtins.tryEval (pkgs.lib.isDerivation p); in if !(is.success && is.value) then \"missing\" else if p.meta.unfree or false then \"closed\" else if (builtins.tryEval p.outPath).success then \"open\" else \"broken\"")
  echo "${said:-unknown}"
}

env_packages=()
env_next=()
env_postgres=no
env_python=no
env_notes=()

add_package() {
  local p
  for p in "${env_packages[@]}"; do [ "$p" != "$1" ] || return 0; done
  env_packages+=("$1")
}

add_kind() {
  local p next
  while IFS= read -r p; do add_package "$p"; done < <(jq -r --arg k "$1" '.kinds[$k].packages[]' "$kinds_file")
  next=$(jq -r --arg k "$1" '.kinds[$k].next' "$kinds_file")
  [ -z "$next" ] || env_next+=("$next")
  [ "$1" != postgres ] || env_postgres=yes
  [ "$1" != python ] || env_python=yes
}

# add_word <what the person typed>: a kind, or a package by its name.
add_word() {
  local kind
  kind=$(kind_named "$1")
  if [ -n "$kind" ]; then add_kind "$kind"; return 0; fi
  [[ "$1" =~ ^[A-Za-z_][A-Za-z0-9_+-]*(\.[A-Za-z_][A-Za-z0-9_+-]*)*$ ]] || die "'$1' is neither a kind nor the name of a package (see: tlonix env --list)"
  have nix-instantiate || die "nix is not here, so '$1' cannot be looked up"
  case "$(package_state "$1")" in
    open) add_package "$1" ;;
    closed) die "'$1' is not free software, and a project's shell takes only what is. For this computer: tlonix virgil install $1" ;;
    broken) die "'$1' is there, but marked as broken, unsafe or not for this kind of computer, so it is not taken" ;;
    unknown) die "'$1' could not be looked up: this computer's package set did not answer (without a network it has to be here already)" ;;
    *) die "there is no package '$1' (kinds: tlonix env --list; packages: search.nixos.org/packages)" ;;
  esac
}

# A Node that the project names, if these packages have it; else it is said.
node_wanted() {
  local file want=""
  for file in .nvmrc .node-version; do
    [ -r "$1/$file" ] || continue
    want=$(sed -n '1s/^v\{0,1\}\([0-9][0-9]*\).*/\1/p' "$1/$file")
    [ -z "$want" ] || break
  done
  [ -n "$want" ] || return 0
  if have nix-instantiate && [ "$(package_state "nodejs_$want")" = open ]; then
    for file in "${!env_packages[@]}"; do
      [ "${env_packages[$file]}" != nodejs ] || env_packages[file]=nodejs_$want
    done
  else
    env_notes+=("$file asks for Node $want, which these packages do not have. You get their usual Node.")
  fi
}

# What the folder holds, as kinds. Sets env_packages, and env_why for the person.
env_why=""
detect() {
  local d=$1 f
  found() { env_why="${env_why:+$env_why, }$1"; }
  if [ -e "$d/package.json" ]; then
    found package.json
    if [ -e "$d/bun.lock" ] || [ -e "$d/bun.lockb" ]; then
      add_kind bun
    elif [ -e "$d/yarn.lock" ]; then
      add_package nodejs
      add_package yarn
    elif [ -e "$d/package-lock.json" ]; then
      add_package nodejs
    else
      add_kind node
    fi
    node_wanted "$d"
  fi
  for f in deno.json deno.jsonc; do [ ! -e "$d/$f" ] || { found "$f"; add_kind deno; }; done
  for f in pyproject.toml requirements.txt setup.py .python-version; do
    [ -e "$d/$f" ] || continue
    found "$f"
    add_kind python
    break
  done
  if [ -e "$d/Cargo.toml" ]; then
    if [ -e "$d/rust-toolchain.toml" ] || [ -e "$d/rust-toolchain" ]; then
      found "Cargo.toml with rust-toolchain"
      add_package rustup
      env_notes+=("The project names its own Rust; rustup fetches that one the first time you use cargo.")
    else
      found Cargo.toml
      add_kind rust
    fi
  fi
  if [ -e "$d/go.mod" ]; then found go.mod; add_kind go; fi
  if [ -e "$d/build.zig" ]; then found build.zig; add_kind zig; fi
  if [ -e "$d/CMakeLists.txt" ]; then found CMakeLists.txt; add_kind c; fi
  if [ -e "$d/meson.build" ]; then
    found meson.build
    add_package meson
    add_package ninja
    add_package pkg-config
  fi
  if [ -e "$d/pom.xml" ]; then found pom.xml; add_kind java; fi
  for f in build.gradle build.gradle.kts; do
    [ -e "$d/$f" ] || continue
    found "$f"
    add_package jdk
    [ -e "$d/gradlew" ] || add_package gradle
  done
  if [ -e "$d/Gemfile" ]; then found Gemfile; add_kind ruby; fi
  # A project that is there does not need to be started.
  env_next=()
}

shell_nix() {
  local p
  cat <<'NIX'
# The tools of this project. They are there when you enter the folder and gone
# when you leave it. To add one, put its name into the list
# (names: https://search.nixos.org/packages).
{
NIX
  pkgs_expr
  cat <<'NIX'
}:
pkgs.mkShell {
  packages = with pkgs; [
NIX
  for p in "${env_packages[@]}"; do printf '    %s\n' "$p"; done
  if [ "$env_postgres" = yes ]; then cat "$postgres_part"; fi
  printf '  ];\n'
  if [ "$env_python" = yes ]; then
    cat <<'NIX'

  # uv brings its own Python: with that one, packages made for any Linux work.
  UV_PYTHON_PREFERENCE = "only-managed";
NIX
  fi
  if [ "$env_postgres" = yes ]; then
    cat <<'NIX'

  shellHook = ''
    export PGDATA="$PWD/.postgres" PGDATABASE=postgres
    export PGHOST="''${XDG_RUNTIME_DIR:-/tmp}/postgres-$(printf %s "$PWD" | cksum | cut -d' ' -f1)"
  '';
NIX
  fi
  printf '}\n'
}

indent() { sed 's/^\(.\)/    \1/'; }

in_git() { have git && [ "$(git -C "$1" rev-parse --is-inside-work-tree 2>/dev/null)" = true ]; }

# What git should not offer to commit, of what will appear in the folder.
unignored() {
  local d=$1 f
  in_git "$d" || return 0
  for f in .direnv $([ "$env_postgres" = no ] || echo .postgres); do
    git -C "$d" check-ignore -q "$f/" 2>/dev/null || echo "$f/"
  done
}

ignore_here() {
  local d=$1 file f
  shift
  [ $# -gt 0 ] || return 0
  file=$(git -C "$d" rev-parse --path-format=absolute --git-path info/exclude) || return 0
  mkdir -p "$(dirname "$file")"
  # (A file that ends without a line break gets one first.)
  if [ -s "$file" ] && [ -n "$(tail -c1 "$file")" ]; then echo >>"$file"; fi
  for f in "$@"; do echo "$f" >>"$file"; done
}

say_enter() {
  if have direnv; then
    echo "  direnv allow      your yes to this folder; the first time, its tools are downloaded"
  else
    echo "  nix-shell         enters it; the first time, its tools are downloaded"
  fi
}

# The folder of a new project (tlonix new), made only after the yes.
new_name=""
make_new() {
  local branch
  branch=$(git config init.defaultBranch 2>/dev/null || true)
  mkdir -- "$new_name" || die "the folder '$new_name' could not be made"
  git init -q -b "${branch:-main}" "$new_name" || die "git could not begin in '$new_name'"
}

cmd_env() {
  local yes=no a w envrc="" shell="" part undo
  local -a words=() ignore=()
  for a in "$@"; do
    case "$a" in
      -h | --help) help_env; return 0 ;;
      -y | --yes) yes=yes ;;
      --list)
        echo "Kinds (more than one is fine, and any package by its name):"
        list_kinds
        return 0
        ;;
      -*) die "env: unknown option '$a' (see: tlonix env --help)" ;;
      *) for part in ${a//,/ }; do words+=("$part"); done ;;
    esac
  done
  if [ -z "$new_name" ] && { [ "$PWD" -ef "$HOME" ] || [ "$PWD" = / ]; }; then
    die "this is not a project's folder. Go into one first, or start one: tlonix new NAME"
  fi
  [ -w . ] || die "you may not write in this folder ($PWD); nothing was changed"

  # A project that already says what it needs keeps its own words.
  local own=""
  if [ -n "$new_name" ]; then
    : # (an empty folder says nothing yet)
  elif [ -e devenv.nix ]; then
    die "this project uses devenv (devenv.nix); nothing was changed"
  elif [ -e shell.nix ]; then
    own=shell.nix envrc="use nix"
  elif [ -e flake.nix ] && grep -Eq 'devShell|mkShell' flake.nix; then
    own=flake.nix envrc="use flake"
  fi
  if [ -n "$own" ] && [ "${#words[@]}" -gt 0 ]; then
    die "$own is already here, and this does not write over it. To add a tool, put its name into its list"
  fi

  if [ -z "$own" ]; then
    envrc="use nix"
    if [ "${#words[@]}" -gt 0 ]; then
      # (Split at a + between two kinds, not in names like c++.)
      for a in "${words[@]}"; do
        if [ -z "$(kind_named "$a")" ] && [[ "$a" =~ ^[a-z]+(\+[a-z]+)+$ ]]; then
          for w in ${a//+/ }; do add_word "$w"; done
        else
          add_word "$a"
        fi
      done
    else
      detect .
      if [ "${#env_packages[@]}" -eq 0 ]; then
        echo "Nothing here says what kind of project this is. Name it:   tlonix env node" >&2
        list_kinds >&2
        exit 1
      fi
      echo "Found here: $env_why"
    fi
    shell=$(shell_nix)
    if [ "$env_python" = yes ] && ! foreign_programs; then
      env_notes+=("The Python that uv fetches is made for other Linuxes, and this system does not start those yet. It needs programs.nix-ld.enable = true.")
    fi
  else
    echo "$own already says what this project needs."
  fi

  local write_envrc=yes
  if [ -z "$new_name" ] && [ -e .envrc ]; then
    write_envrc=no
    if [ -n "$own" ]; then
      if grep -Eq '^[[:space:]]*use[ _](nix|flake|devenv)' .envrc; then
        echo "And .envrc brings it when you enter the folder. If it does not, the word is: direnv allow"
      else
        echo "Your .envrc does not use it. Add this line to it:   $envrc"
      fi
      return 0
    fi
  fi

  if [ -n "$new_name" ]; then
    ignore=(.direnv/)
    [ "$env_postgres" = no ] || ignore+=(.postgres/)
    echo "This makes the folder $PWD/$new_name, with git in it, and writes there:"
  else
    mapfile -t ignore < <(unignored .)
    echo "This will be written in $PWD:"
  fi
  if [ -n "$shell" ]; then
    printf '\n  shell.nix\n'
    indent <<<"$shell"
  fi
  if [ "$write_envrc" = yes ]; then
    printf '\n  .envrc\n'
    indent <<<"$envrc"
  fi
  if [ "${#ignore[@]}" -gt 0 ]; then
    printf '\n  and in .git/info/exclude, which is yours and not the project'"'"'s:\n'
    printf '    %s\n' "${ignore[@]}"
  fi
  echo
  for a in "${env_notes[@]}"; do echo "$a"; done
  confirm "$yes" "Write this?"

  if [ -n "$new_name" ]; then
    make_new
    cd -- "$new_name" || die "'$new_name' cannot be entered"
  fi
  # (noclobber: a file that appeared meanwhile is not written over either.)
  if [ -n "$shell" ]; then
    (set -C; printf '%s\n' "$shell" >shell.nix) 2>/dev/null || die "shell.nix could not be written here"
  fi
  if [ "$write_envrc" = yes ]; then
    (set -C; printf '%s\n' "$envrc" >.envrc) 2>/dev/null || die ".envrc could not be written here"
  fi
  if [ "${#ignore[@]}" -gt 0 ]; then ignore_here . "${ignore[@]}"; fi

  echo "Written. Next:"
  if [ -n "$new_name" ]; then echo "  cd $new_name"; fi
  if [ "$write_envrc" = no ]; then echo "  add this line to your .envrc:   $envrc"; fi
  say_enter
  for a in "${env_next[@]}"; do printf '  %-17s starts it\n' "$a"; done
  if [ -n "$new_name" ]; then
    echo "To undo it: delete the folder $new_name."
  elif [ -n "$shell" ]; then
    undo="shell.nix"
    [ "$write_envrc" = no ] || undo+=", .envrc"
    echo "To undo it: delete $undo and .direnv."
    [ "$env_postgres" = no ] || echo "The database's data is in .postgres; before you delete that: db stop."
  else
    echo "To undo it: delete .envrc and .direnv."
  fi
}

cmd_new() {
  local yes=no a name=""
  local -a words=()
  for a in "$@"; do
    case "$a" in
      -h | --help) help_new; return 0 ;;
      -y | --yes) yes=yes ;;
      -*) die "new: unknown option '$a' (see: tlonix new --help)" ;;
      *) if [ -z "$name" ]; then name=$a; else words+=("$a"); fi ;;
    esac
  done
  [ -n "$name" ] || die "usage: tlonix new NAME [kind] (see: tlonix new --help)"
  [[ "$name" =~ ^[A-Za-z0-9_][A-Za-z0-9._-]*$ ]] || die "a project's name is one word of letters, digits, . _ and -"
  [ -w . ] || die "you may not write in this folder ($PWD); nothing was changed"
  [ ! -e "$name" ] || die "there is already a '$name' here; nothing was changed"

  new_name=$name
  if [ "${#words[@]}" -gt 0 ]; then
    [ "$yes" = no ] || words+=(--yes)
    cmd_env "${words[@]}"
    return
  fi
  echo "This makes the folder $PWD/$name, with git in it."
  confirm "$yes" "Make it?"
  make_new
  echo "It is here. Next:"
  echo "  cd $name"
  echo "  tlonix env node   its tools, or another kind (tlonix env --list)"
}
