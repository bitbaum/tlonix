# From an idea to a running project: `tlonix new`, `env`, `git`, the choice of
# a coding helper, doctor's lines for builders, and Tab. In a home of its own,
# with a stand-in for nix-instantiate that knows three packages; the files it
# writes are then read by the real Nix.
#
#   cli=<the tlonix package> nixpkgs=<nixpkgs> lock=<a flake.lock> bash distro/tests/projects.sh
set -uo pipefail
tlonix="$cli/bin/tlonix"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
failures=0
pass() { echo "ok    $*"; }
fail() {
  echo "FAIL  $*"
  failures=$((failures + 1))
}
is() { # is <description> <command...>
  local desc=$1
  shift
  if "$@"; then pass "$desc"; else fail "$desc"; fi
}
expect() { # expect <description> <exit> <text> -- <command...>
  local desc=$1 code=$2 text=$3 out got
  shift 4
  out=$("$@" </dev/null 2>&1)
  got=$?
  if [ "$got" = "$code" ] && grep -qF -- "$text" <<<"$out"; then pass "$desc"; else
    fail "$desc (exit $got, wanted $code)"
    sed 's/^/      | /' <<<"$out"
  fi
}
# typed <answers> <command>: with a terminal, as a person types.
# (A line `wait` is a moment's wait: ssh-keygen drops what was typed before it asks.)
typed() {
  local part
  while IFS= read -r part; do
    if [ "$part" = wait ]; then sleep 3; else printf '%s\n' "$part"; fi
  done < <(printf "$1") | timeout 60 script -qec "$2" /dev/null 2>&1 | tr -d '\r'
}

nix_real=$(command -v nix-instantiate)
mkdir -p "$work/bin" "$work/home" "$work/flake" "$work/dev"
cat >"$work/bin/nix-instantiate" <<'STUB'
#!/bin/sh
echo asked >>"$WORK/asked"
case "$*" in
  *'"hello"'* | *'"nodejs_22"'*) echo '"open"' ;;
  *'"obsidian"'*) echo '"closed"' ;;
  *'"brokenthing"'*) echo '"broken"' ;;
  *'"unreachable"'*) exit 1 ;;
  *) echo '"missing"' ;;
esac
STUB
chmod +x "$work/bin/nix-instantiate"
cp "$lock" "$work/flake/flake.lock"
echo '{ }' >"$work/flake/flake.nix"
export WORK=$work HOME="$work/home" PATH="$work/bin:$PATH" TLONIX_FLAKE_DIR="$work/flake" TLONIX_CLI_CONF=/nonexistent
export TLONIX_DEV="$work/dev" TLONIX_LOADER="$work/loader" TLONIX_DOCKER_SOCKET="$work/docker.sock"
unset XDG_CONFIG_HOME TLONIX_CODE DIRENV_DIR GIT_CONFIG_GLOBAL || true
# The Nixpkgs pin. The lock also names Loki, and that commit is written first.
rev=$(sed -n '/"nixpkgs": {/,/^    },$/s/.*"rev": "\([0-9a-f]*\)".*/\1/p' "$lock" | head -1)

begin() { # begin <name> [file...]: a folder with these empty files, and into it
  mkdir -p "$work/p/$1"
  cd "$work/p/$1" || exit 1
  shift
  local f
  for f in "$@"; do : >"$f"; done
}
list_is() { # the tools in shell.nix, in order
  [ "$(sed -n '/packages = with pkgs/,/^  \];/p' shell.nix | sed -n 's/^    \([a-z][A-Za-z0-9_.-]*\)$/\1/p' | tr '\n' ' ')" = "$1 " ]
}
reads() { # the real Nix reads ./shell.nix, down to the shell it would build
  local out
  out=$(NIX_STATE_DIR="$work/nix" NIX_LOG_DIR="$work/nix" "$nix_real" --store dummy:// --readonly-mode --eval \
    -E "(import ./shell.nix { pkgs = import $nixpkgs { system = \"$system\"; }; }).drvPath" 2>&1) && [[ "$out" == *nix-shell.drv* ]] && return 0
  sed 's/^/      | /' <<<"$out"
  return 1
}

# ── env: what the folder holds ──────────────────────────────────────────────
expect "env --help" 0 "Usage: tlonix env" -- "$tlonix" env --help
expect "env --list" 0 "python    Python, through uv" -- "$tlonix" env --list
begin node package.json
expect "env shows the files and asks; without a terminal nothing happens" 1 "Pass --yes" -- "$tlonix" env
is "nothing was written before the yes" [ ! -e shell.nix -a ! -e .envrc ]
expect "env says why" 0 "Found here: package.json" -- "$tlonix" env --yes
is "a package.json gives Node and pnpm" list_is "nodejs pnpm"
is ".envrc is one line" [ "$(cat .envrc)" = "use nix" ]
is "the packages are this machine's own, by commit" grep -q "nixpkgs/archive/$rev.tar.gz" shell.nix
is "and by hash" grep -q 'sha256 = "sha256-' shell.nix
is "Nix reads it" reads
is "outside git nothing is said about git" [ ! -e .git ]
cp shell.nix "$work/before"
expect "a second time: already there" 0 "shell.nix already says" -- "$tlonix" env --yes
expect "a kind over a shell.nix that is there is refused" 1 "does not write over it" -- "$tlonix" env python --yes
is "and it is as it was" cmp -s shell.nix "$work/before"

begin yarn package.json yarn.lock
"$tlonix" env --yes >/dev/null </dev/null
is "yarn.lock gives yarn" list_is "nodejs yarn"
begin old-node package.json
echo v22.1.0 >.nvmrc
"$tlonix" env --yes >/dev/null </dev/null
is "the Node a project names, where there is one" list_is "nodejs_22 pnpm"
begin older-node package.json
echo 12 >.nvmrc
expect "a Node that is not there is said" 0 "asks for Node 12, which these packages do not have" -- "$tlonix" env --yes
begin mixed pyproject.toml go.mod
"$tlonix" env --yes >/dev/null </dev/null
is "two kinds in one folder" list_is "uv go gopls"
is "uv uses its own Python, which packages from elsewhere work with" grep -q 'UV_PYTHON_PREFERENCE = "only-managed"' shell.nix
is "Nix reads it" reads
begin rusty Cargo.toml
"$tlonix" env --yes >/dev/null </dev/null
is "Cargo.toml gives Rust" list_is "cargo rustc clippy rustfmt rust-analyzer"
begin rusty-own Cargo.toml rust-toolchain.toml
expect "a Rust the project names is left to rustup" 0 "rustup fetches that one" -- "$tlonix" env --yes
is "and only rustup is written" list_is "rustup"

begin empty
expect "an empty folder: name the kind" 1 "Name it:" -- "$tlonix" env
expect "a package by its name" 0 "hello" -- "$tlonix" env go,hello --yes
is "is in the list" list_is "go gopls hello"
begin refusals
expect "a closed package is refused, with where to get it" 1 "tlonix virgil install obsidian" -- "$tlonix" env node obsidian --yes
expect "a package that does not exist" 1 "there is no package 'nosuchthing'" -- "$tlonix" env nosuchthing --yes
expect "one that is marked as broken" 1 "marked as broken" -- "$tlonix" env brokenthing --yes
expect "when Nix cannot look, it does not say there is none" 1 "could not be looked up" -- "$tlonix" env unreachable --yes
expect "words that are not names never reach Nix" 1 "neither a kind" -- "$tlonix" env '"; evil' --yes
is "nothing was written" [ -z "$(ls -A)" ]
cd "$HOME" || exit 1
expect "the home folder is not a project" 1 "not a project's folder" -- "$tlonix" env node --yes

if [ "$(id -u)" -ne 0 ]; then
  begin readonly go.mod
  chmod 555 .
  expect "a folder that is not yours to write: said before anything is asked" 1 "may not write in this folder" -- "$tlonix" env
  expect "new says it too" 1 "may not write in this folder" -- "$tlonix" new shop
  chmod 755 .
fi
begin "two words" go.mod
"$tlonix" env --yes >/dev/null </dev/null
is "a folder with a space in its name" reads
begin capital
"$tlonix" env Python --yes >/dev/null </dev/null
is "a kind with a capital letter" list_is "uv"
expect "uv's Python needs the loader; without it that is said" 0 "programs.nix-ld.enable" -- "$tlonix" new nold python --yes
: >"$work/stub-ld"
expect "NixOS's own stand-in is not one" 0 "programs.nix-ld.enable" -- env TLONIX_LOADER="$work/stub-ld" "$tlonix" new stub python --yes
: >"$work/real-ld"
out=$(TLONIX_LOADER="$work/real-ld" "$tlonix" new withld python --yes 2>&1 </dev/null)
is "with it nothing is said" [ -z "$(grep nix-ld <<<"$out")" -a -e withld/shell.nix ]

begin flake
echo '{ outputs = _: { devShells = { }; }; }' >flake.nix
expect "a project with a flake of its own keeps it" 0 "flake.nix already says" -- "$tlonix" env --yes
is "and is entered with it" [ "$(cat .envrc)" = "use flake" -a ! -e shell.nix ]
begin envrc go.mod
echo 'export A=1' >.envrc
expect "an .envrc that is there is not touched" 0 "add this line to your .envrc:   use nix" -- "$tlonix" env --yes
is "it is as it was" [ "$(cat .envrc)" = "export A=1" ]
begin nolock go.mod
expect "without a lock file: the computer's own packages" 0 "import <nixpkgs> { }" -- env TLONIX_FLAKE_DIR=/nonexistent "$tlonix" env --yes
is "Nix reads that too" reads

begin inside
git init -q .
printf 'mine' >.git/info/exclude
expect "in git: the folder it keeps is not offered to commit" 0 ".git/info/exclude" -- "$tlonix" env zig --yes
mkdir .direnv && : >.direnv/x
is "git sees the two files and no more" [ "$(git status --porcelain | tr '\n' ' ')" = "?? .envrc ?? shell.nix " ]
is "a line that was there stays whole" grep -qx mine .git/info/exclude
is "git's own list of changes was not touched" [ -z "$(git diff --cached --name-only)" ]

begin typed
out=$(typed 'n\n' "$tlonix env go")
is "answered n: nothing is written" [ -z "$(ls -A)" ]
out=$(typed 'y\n' "$tlonix env go")
is "answered y: written" list_is "go gopls"

# ── new ─────────────────────────────────────────────────────────────────────
begin new
expect "new --help" 0 "Usage: tlonix new" -- "$tlonix" new --help
expect "new asks first" 1 "Pass --yes" -- "$tlonix" new shop web+postgres
is "and made nothing" [ -z "$(ls -A)" ]
expect "new NAME kinds" 0 "cd shop" -- "$tlonix" new shop web+postgres --yes
cd shop || exit 1
is "a git repository" [ -d .git ]
is "with Node and a database" list_is "nodejs pnpm postgresql.out"
is "the database's command is there" grep -q 'writeShellScriptBin "db"' shell.nix
is "Nix reads it" reads
mkdir .postgres && : >.postgres/x
is "its data is not offered to commit" [ "$(git status --porcelain | tr '\n' ' ')" = "?? .envrc ?? shell.nix " ]
cd .. || exit 1
expect "a folder that is there is left alone" 1 "already a 'shop'" -- "$tlonix" new shop node --yes
expect "a name is one word" 1 "one word" -- "$tlonix" new ../away --yes
expect "without a kind: a folder with git" 0 "tlonix env node" -- "$tlonix" new plain --yes
is "and nothing else in it" [ "$(ls -A plain)" = .git ]

# ── git ─────────────────────────────────────────────────────────────────────
cd "$HOME" || exit 1
expect "git --help" 0 "Usage: tlonix git" -- "$tlonix" git --help
expect "git, without a terminal, only says how it stands" 0 "Name:   not set" -- "$tlonix" git
expect "git key without a key" 1 "there is no key" -- "$tlonix" git key
expect "doctor: git without a name is no warning" 1 "ok    git is here; before the first change" -- env TLONIX_FLAKE_DIR=/nonexistent "$tlonix" doctor
typed 'Ada Example\nada@example.org\ny\nn\n' "$tlonix git" >/dev/null
is "answered n: nothing is set and no key is made" [ ! -e .gitconfig -a ! -e .ssh/id_ed25519 ]
out=$(typed 'Ada Example\nnot an address\nada@example.org\ny\ny\nwait\n\nwait\n\n' "$tlonix git")
is "the name" [ "$(git config --global user.name)" = "Ada Example" ]
is "the address, asked again until it is one" [ "$(git config --global user.email)" = ada@example.org ]
is "a key, which only the person can read" [ "$(stat -c %a .ssh/id_ed25519)" = 600 ]
is "the public half is shown" grep -qF "$(cat .ssh/id_ed25519.pub)" <<<"$out"
is "the private half is not" [ -z "$(grep -F 'PRIVATE KEY' <<<"$out")" ]
sum=$(cksum <.ssh/id_ed25519)
out=$(typed '\n\n' "$tlonix git")
is "again, with Enter twice: nothing changes" grep -q "set up already" <<<"$out"
is "the key is the same one" [ "$(cksum <.ssh/id_ed25519)" = "$sum" ]
expect "git key prints it" 0 "ssh-ed25519 " -- "$tlonix" git key

# ── the coding helper ───────────────────────────────────────────────────────
for h in claude codex; do
  printf '#!/bin/sh\necho "%s with TOOLS=$TOOLS"\n' "$h" >"$work/bin/$h"
  chmod +x "$work/bin/$h"
done
expect "code: the first that is here" 0 "claude with" -- "$tlonix" code
expect "code --default NAME" 0 "opens codex from now on" -- "$tlonix" code --default codex
expect "code opens it" 0 "codex with" -- "$tlonix" code
expect "a helper named wins over it" 0 "claude with" -- "$tlonix" code claude
expect "TLONIX_CODE wins over it" 0 "claude with" -- env TLONIX_CODE=claude "$tlonix" code
expect "--list marks it" 0 "codex     opens with tlonix code" -- "$tlonix" code --list
expect "--list says how to get another" 0 "tlonix virgil install gemini-cli" -- "$tlonix" code --list
expect "one that is not here is not taken" 1 "tlonix virgil install aider-chat" -- "$tlonix" code --default aider
expect "--default says which" 0 "codex" -- "$tlonix" code --default
expect "doctor names it" 1 "ok    tlonix code opens codex" -- env TLONIX_FLAKE_DIR=/nonexistent "$tlonix" doctor
echo a-helper-long-gone >.config/tlonix/coding-helper
expect "doctor: a chosen one that is gone is a warning" 1 "warn  tlonix code should open a-helper-long-gone" -- env TLONIX_FLAKE_DIR=/nonexistent "$tlonix" doctor
expect "--default none" 0 "first helper that is installed" -- "$tlonix" code --default none
expect "and the first one opens again" 0 "claude with" -- "$tlonix" code
# With the folder's own tools, once they are allowed (the real direnv).
begin tools
echo "echo loaded >>'$work/loaded'; export TOOLS=here" >.envrc
mkdir sub
expect "a folder not allowed yet: the word for it is said" 0 "direnv allow" -- "$tlonix" code
is "and nothing of it ran" [ ! -e "$work/loaded" ]
out=$("$tlonix" code 2>/dev/null </dev/null)
is "the helper opens without its tools" [ "$out" = "claude with TOOLS=" ]
expect "doctor says it waits" 1 "ok    this folder has its own tools; they wait" -- env TLONIX_FLAKE_DIR=/nonexistent "$tlonix" doctor
direnv allow
expect "doctor: allowed" 1 "and you allowed them" -- env TLONIX_FLAKE_DIR=/nonexistent "$tlonix" doctor
is "doctor only looks: it does not run the project's file" [ ! -e "$work/loaded" ]
expect "allowed: the helper has the project's tools" 0 "claude with TOOLS=here" -- "$tlonix" code
cd sub || exit 1
expect "also from a folder inside it" 0 "claude with TOOLS=here" -- "$tlonix" code
cd .. || exit 1
echo 'exit 1' >.envrc
direnv allow
expect "tools that do not load: said, and the helper opens" 0 "did not load" -- "$tlonix" code
cd "$HOME" || exit 1

# ── doctor ──────────────────────────────────────────────────────────────────
out=$("$tlonix" doctor 2>&1 </dev/null)
is "doctor: git" grep -q "git saves your changes as Ada Example" <<<"$out"
is "doctor: what is not here is not mentioned" [ -z "$(grep -E 'other Linuxes|board|containers|closed programs' <<<"$out")" ]
: >"$work/dev/ttyUSB0"
chmod 000 "$work/dev/ttyUSB0"
: >"$work/dev/ttyACM0"
: >"$work/nix-ld"
ln -s nix-ld "$work/loader"
echo '{ "unfree": ["claude-code"] }' >"$work/flake/tlonix.json"
out=$("$tlonix" doctor 2>&1 </dev/null)
is "doctor: a board that is yours" grep -q "ok    the board at $work/dev/ttyACM0" <<<"$out"
if [ "$(id -u)" -ne 0 ]; then is "doctor: a board that is not" grep -q "warn  the board at $work/dev/ttyUSB0" <<<"$out"; fi
is "doctor: programs for other Linuxes" grep -q "ok    programs made for other Linuxes" <<<"$out"
is "doctor: the closed programs agreed to" grep -q "closed programs you agreed to: claude-code" <<<"$out"

# ── Tab ─────────────────────────────────────────────────────────────────────
tab() { # tab <words...>: what Tab offers for the last of them
  PATH="$cli/bin:$PATH" bash -c '. "$0"; COMP_WORDS=(tlonix "$@"); COMP_CWORD=$#; _tlonix; echo "${COMPREPLY[*]}"' \
    "$cli/share/bash-completion/completions/tlonix" "$@"
}
is "Tab: a command" [ "$(tab en)" = env ]
is "Tab: a kind" [ "$(tab env post)" = postgres ]
is "Tab: a helper" [ "$(tab code cod)" = codex ]
is "Tab: a word of world set" [ "$(tab world set tod)" = today ]
is "Tab: every command it offers has help" bash -c 'for c in $1; do "$2" help "$c" >/dev/null || exit 1; done' _ "$(tab "" | sed 's/ --.*//')" "$tlonix"

echo
if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
