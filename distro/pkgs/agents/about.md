# This computer runs Tlonix

Tlonix is NixOS with the KDE Plasma desktop on Wayland. The whole system is built from text files, and every version before is kept. This page was made with the system; what the person says and what the project says come before it.

## What is declared where

- The system: `@flake@/flake.nix` and the files it names, configuration `@configuration@`. Its own options are `tlonix.*`: /etc/tlonix/options.md.
[systemSettings]
- `@flake@/@systemSettings@` is written by Virgil, the system's guide, after the person's yes. Do not edit it.
[/systemSettings]
- `/etc`, `/run/current-system` and `/nix/store` are results, not sources. Edits there fail or are lost.
- The person's desktop settings are their own, in their home folder.
- What one project needs: that project's `flake.nix` or `shell.nix`.

## A program that is missing

There is no apt, dnf, pacman or brew here.

- Once: `nix shell nixpkgs#NAME -c COMMAND` (more than one: `nixpkgs#A nixpkgs#B`).
- For this project: in its `flake.nix`, then `nix develop -c COMMAND`. In a git repository Nix sees only files git knows: `git add` a new one first.
[direnv]
- Your shell may not load a project's `.envrc`: `direnv exec . COMMAND`, once the person has allowed it (`direnv allow` is theirs).
[/direnv]
- Python: a virtual environment in the project (`nix shell nixpkgs#uv -c uv venv`). `npm install -g`, and `pip install` outside one, fail here.
- For the whole computer: propose it (below).
[nixLd]
- Programs built for other Linux systems start here (nix-ld). Where one misses a library, take the package from nixpkgs.
[/nixLd]

## Asking this computer

These change nothing and answer in JSON:

@commands@

There are also @others@; each has `--help`.

## Changing the system

[guide]
Only the person can say yes, in Virgil's window. You propose, one of two ways:

- the tool `propose_change` of the MCP server `tlonix mcp`, where you have it (`tlonix agents add` gives it, after the person's yes);
- `tlonix virgil WORDS`, for example `tlonix virgil install blender`: it opens his window with those words.

It is built first and used after their yes. Until then say that it waits, not that it is done.
[/guide]
[noGuide]
Say which lines you would change in `@flake@` and let the person apply them.
[/noGuide]

## Never, unless the person asks for exactly that

- `sudo`, `run0`, `nixos-rebuild switch`, or `--yes` on `tlonix update` and `tlonix rollback`.
- `nix profile install` or `nix-env -i`: they add programs the description does not know.
- Change `system.stateVersion`, or delete old versions of the system.
- Kill what is on a port without asking: `tlonix ports` says whose it is.
- Read keys, passwords or the keyring, or press yes for the person.

## Going back

- The system: `tlonix rollback`, or an earlier version in the menu when the computer starts. Personal files are not part of it.
[guide]
- A desktop setting changed with Virgil: Undo in his window.
[/guide]
- A folder where `tlonix code` or Loki started you: `tlonix code --undo` puts its files back as they were. It is the person's to run.
