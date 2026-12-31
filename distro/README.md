# Tlonix 0.1

Tlonix is a NixOS whose desktop follows the real sky. Version 0.1 is the
first one somebody else can install. It is two things:

- **A NixOS module.** An existing NixOS machine becomes Tlonix with one flake
  input and `tlonix.enable = true`: KDE Plasma 6 on Wayland, the sky as the
  wallpaper, light colours by day and dark ones by night, switched by the sun.
- **The sky by itself.** A Plasma 6 wallpaper that draws the Sun, the Moon,
  the stars and the weather over your place, and under them a World: a place
  that does not exist, lit by that sky. For any distribution.
- **Virgil, the guide.** Meta+Space opens a small window: say or touch what
  you want, and the desktop changes while you watch. Meta+Alt+Space opens
  him listening; a second press means done. Keep writes it down,
  Undo puts it back. See "Virgil" below. The keys are `tlonix.keys`
  ([`keys/scheme.json`](keys/scheme.json), [`keys/KEYS.md`](keys/KEYS.md)).

And, as a preview of the version after it:

- **An image** (`distro/iso/`). Written to a USB stick, it starts a computer
  into the Tlonix desktop without touching its disk, and one icon installs
  it: NixOS with the flake of `distro/template/`, the disk encrypted unless
  you untick it. Started and installed in virtual machines only; no real
  computer yet. See "The image" below.

What it is not, yet:

- Virgil knows **59 settings** by name, and how to install apps. For any other
  change to the system he needs a model you chose, and proposes it: it is
  built first, and used only after the system's password dialog. He acts only
  on what you ask.
- It brings **few applications** beyond what Plasma brings (a video player, a
  calculator and a clock), and no binary cache
  of its own: its small packages are built on your machine, everything
  else comes from the public NixOS cache.
- The **licence is MIT**: the file `LICENSE` at the top of the repository.

The page for somebody installing it is [`docs/install.md`](../docs/install.md).
This file is the reference: every option, everything the module changes, how
each claim is checked, and how the checks are run.

## Use it

### On a NixOS machine that already uses a flake

```nix
{
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";
  inputs.tlonix.url = "github:bitbaum/tlonix/stable";
  inputs.tlonix.inputs.nixpkgs.follows = "nixpkgs";

  outputs = { nixpkgs, tlonix, ... }: {
    nixosConfigurations.mine = nixpkgs.lib.nixosSystem {
      modules = [
        ./configuration.nix
        tlonix.nixosModules.tlonix
        { tlonix.enable = true; }
      ];
    };
  };
}
```

Then `sudo nixos-rebuild switch --flake .#mine`, and log out and in again.

### On a NixOS machine that does not

```sh
cd /etc/nixos
sudo nix --extra-experimental-features 'nix-command flakes' flake init -t github:bitbaum/tlonix
sudo nixos-rebuild switch --flake /etc/nixos#tlonix
```

The first command writes one file, `flake.nix` ([the template](template/flake.nix)),
next to the `configuration.nix` NixOS made when it was installed. It is
commented line by line. The second builds the machine it describes and
switches to it.

### Only the sky, on any Plasma 6 desktop

```sh
nix run github:bitbaum/tlonix#install-sky             # install it for you
nix run github:bitbaum/tlonix#install-sky -- select   # make it the wallpaper
nix run github:bitbaum/tlonix#install-sky -- remove   # take it away again
```

It needs [Nix](https://nixos.org/download/) with flakes switched on, writes
only into `~/.local/share/plasma/wallpapers/com.tlonix.sky`, and needs no
root. Without `select` you choose it yourself: right-click the desktop,
"Desktop and Wallpaper", "Wallpaper type": Tlonix Sky.

The same wallpaper as one archive, for Plasma's own tool:

```sh
nix build github:bitbaum/tlonix#sky-plasmoid
kpackagetool6 --type Plasma/Wallpaper --install result/tlonix-sky-0.1.0.tar.gz
```

No archive is published for download yet; it is built by the command above.

## The `tlonix` command

Every machine with `tlonix.enable = true` has one command, `tlonix`, for the
things a person does with the machine. Each level answers `--help`.

| Command | What it does |
| --- | --- |
| `tlonix status` | this machine: whether it is Tlonix, the generation that runs, the NixOS version, the machine's flake and what its `flake.lock` pins, how the automatic updates are going, and the World each desktop shows |
| `tlonix update` | gets the newest versions now, through the same service as the hourly look, says what changed and asks before using them (`--yes` answers for you). After they are used, Loki's agent is restarted if it reports no running task; if it is at work, it waits until the next login. With `tlonix.updates.enable = false` it runs the two commands by hand, printed first |
| `tlonix rollback` | switches back to the system before, the same way (`--yes` answers for you) |
| `tlonix generations` | the earlier systems, and which one runs |
| `tlonix world list` | the Worlds, and which one each desktop shows |
| `tlonix world set <World>` | shows a World, or `next`, `today`, `none` |
| `tlonix virgil` | opens Virgil, the guide (also Meta+Space) |
| `tlonix ask WORDS` | asks Virgil from the terminal; what another command says can be sent along (`journalctl -b -p err \| tlonix ask what is wrong`). `--about FILE` sends a file: a text, a PDF's text, a picture, or the names in a folder. Says who it goes to; what he would change waits for your yes in his window |
| `tlonix explain` | why the last command failed; `tlonix explain crash` for a program that crashed. Shows everything it would send, and asks first |
| `tlonix settings`, `programs`, `keys`, `playing` | what Virgil can change and how it stands, what is in the menu, the keys, what plays |
| `tlonix new NAME [kind]` | starts a project: a folder with git, and with its own tools if you name a kind; shows what it makes and asks first |
| `tlonix env [kind]` | gives the project in this folder its own tools (`shell.nix` and direnv's .envrc file), chosen by what the folder holds or by name; shows both and asks, and never writes over a file; `--list` names the kinds |
| `tlonix git` | sets git up with a few questions: your name, your address, a key for this computer if you want one; nothing is sent. `tlonix git key` prints the public half |
| `tlonix code [helper]` | starts your coding helper in the folder you are in, with the project's own tools once you allowed them; `--list` shows which are here and which are at work, `--default` chooses the one that opens (else the first that is installed; `TLONIX_CODE` wins). The folder is kept as it was before (all but what a build leaves, files over 20 MB and projects inside it), and `tlonix code --undo` puts it back. `--here` starts OpenCode, Codex or Claude Code with a model on this computer (Ollama: `tlonix.ai.local.enable`): the largest you have that fits its memory and can work with files, under a second name that remembers 64,000 tokens (Ollama's own 4,000 are too few for this); with none it offers one that fits, and downloads it only after a yes. Nothing is written into the helper's own settings. `--box` starts any of them in a box (bubblewrap): it sees the project, read-only programs of the system and a home folder of the box's own (`~/.local/state/tlonix/box`, where it signs in once), and none of your other folders, keys, sockets or variables; the project's git hooks and git settings are read-only in it, because git runs them outside. The network stays open, so what is in the project can still be sent. `TLONIX_CODE_BOX=1` always uses it |
| `tlonix try PROGRAM` | uses a program without installing it, from the nixpkgs this system is built from: one with a window opens, a command is there in this terminal until you type `exit`. It says what it is and how much it downloads, and asks when that is over 200 MB, when it is closed, and when it would have to be built. `--clean` gives it an empty home folder that is thrown away |
| `tlonix ports` | what your own programs answer on: the port, the program, its folder, since when, and whether other computers could ask it; `stop PORT` ends one after a yes, never by force. A helper can read the list through `tlonix mcp`; what looks like a password in a command is taken out |
| `tlonix safety` | how much of this computer your coding helpers may reach, those of `tlonix code` and work sent from Loki: Open, Protected or Locked, each with what it keeps and what can still go wrong; `set LEVEL` changes it at once, for those that start from then on |
| `tlonix agents` | the coding helpers here, and what each knows of this computer; `add` gives one the tools of `tlonix mcp`, `remove` takes them back. Both show what they would write, and ask |
| `tlonix mcp` | those tools, for a helper to start: reading how the computer is, and proposing a change that waits for your yes in Virgil |
| `tlonix shell plain` | new terminals have nothing added (`comfort` gives it back); your own choice, nobody else's |
| `tlonix backup` | an encrypted copy of your home folder on a drive you plug in; nothing goes over the network. `setup` shows a recovery phrase first and asks for a few of its words back; then it backs up once a day by itself when the drive is there. `list`, `restore FILE`, `restore --all`, `status`, `check` (reads everything back), `phrase`, `off` |
| `tlonix shell colours desktop` | terminals are light while the desktop is light and dark while it is dark (`dark`: always dark, as they come); your own choice too |
| `tlonix account` | this computer on your account at tlonix.com, if you want one; nothing needs it, and nothing is sent before you link it. `link` shows a code to type on the website (no password in the terminal), `report` shows what is said and says it, `unlink` gives the key back |
| `tlonix setup` | the apps you added with Virgil, the look and the keys you changed, as one small file you can read. `save FILE` writes it; `save` alone keeps it on your linked account, encrypted with a phrase only you know. `restore [FILE]` shows how it differs from this computer and asks; the apps go through Virgil, who builds them and asks again |
| `tlonix doctor` | basic checks of this machine, each with ok, warn or FAIL: among them the updates, room on `/boot`, and the graphics card with the line for a better driver |
| `tlonix doctor --report` | writes what this computer is and which of its parts work into a text file in your home folder, without serial numbers, network addresses or names; it sends nothing |
| `tlonix help [command]` | the help, or the help of one command |
| `tlonix --version` | the version |

Tab completes all of these in bash.

The package set in a `shell.nix` that `tlonix env` writes is the one in this
machine's `flake.lock`, by commit and hash. Another computer gets the same,
and this one has it already. It is a `shell.nix` and not a flake because git
has to know a flake's files before Nix sees them, and because outside git a
flake's whole folder is copied. The tools themselves come from
`cache.nixos.org` when you first enter the folder after `direnv allow`.

`tlonix update` and `tlonix status` find the machine's flake through
`/etc/tlonix/cli.conf`, which the module writes from `tlonix.updates.flake` and
`tlonix.updates.configuration`. `TLONIX_FLAKE_DIR` and `TLONIX_CONFIGURATION`
in the environment win over that file. Without a terminal, `update` and
`rollback` change nothing unless they are given `--yes`.

`status`, `doctor`, `generations`, `world list`, `settings`, `programs`, `keys`
and `playing` answer programs too, with `--json`. `tlonix ask` and `tlonix
explain` send what they send through Virgil, to the model you chose for him and
to nobody else (see the ledger below).

The command alone is `nix build github:bitbaum/tlonix#cli`.

### Your files, on a drive of yours

`tlonix backup` is [restic](https://restic.net) with the decisions made. What
it holds to:

- **Off until you set it up**, and then nothing leaves the computer but onto
  that drive. The drive is known by its filesystem's number, not by its name
  or its folder: a folder where the drive has been is not the drive, and
  another drive of the same name is not either. A part of the computer's own
  disk is not offered.
- **The phrase comes first**: eight words, for paper. (From the 2048 of
  [BIP-39](https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt),
  which is under the MIT licence: 88 bits.) Whoever has the drive and
  the phrase can read the files; without the phrase nobody can, and we cannot
  help. It is kept in your keyring so that the backup can run by itself. It is
  never taken from the command line and never put on one, in the environment or
  in a file; restic gets it through a pipe.
- **What is not in it**: caches, the trash, `node_modules` and folders marked
  as a cache, installed Steam games (saved games are in), Ollama's models,
  containers with their volumes, and other disks mounted under your home
  folder (`setup` names those). A database that is being written to is copied
  as it is at that moment; for one that matters, make its own dump as well.
- **A drive pulled out in the middle** leaves the earlier backups whole, and
  the broken one is not called a backup. The next one looks the drive over
  first. On a full drive older backups make room and it is tried once more; if
  that is not enough it says so. Kept are 14 days, 8 weeks, 24 months and 50
  years, one of each.
- **Restoring writes over nothing.** One file comes back beside the one that is
  there, with its date in the name. `restore --all` brings everything to the
  disk first and only then into the home folder; where the two differ it asks,
  and what you replace is put into a folder "Before the restore". Who may open
  a folder that is here already stays as it is. It goes on where it stopped
  when the drive was pulled out. The computer's description (`/etc/nixos`) is
  in the backup too, and comes back to a folder you name:
  `tlonix backup restore /etc/nixos --to FOLDER`.
- **A drive that is failing** gives back what it can: the rest is restored, and
  each file that did not come whole is named and put into a folder "Not whole",
  never in its place.
- **Two computers on one drive** are kept apart, each with its own phrase, or
  together under one and told apart by name.
- What the drive does show to anybody: that there is a Tlonix backup, how
  large, and when it was written. No name of a file, person or computer.

## Apps that need more than their package

Most apps Virgil installs are a package and nothing more. The few that need a
service, an open port, a part of the kernel or a rule for a device stand in one
table, [`modules/app-needs.nix`](modules/app-needs.nix): Docker and Podman,
PlatformIO, OBS Studio, Ardour, Steam, Lutris, Tailscale, LocalSend, Syncthing,
Virtual Machine Manager, PulseView, Gqrx and SDR++. What an app needs is in the
sentence you say yes to, it is switched on with the app and gone with it, and
it puts nobody into a group. Each is a default that a line of yours overrides.
The table is read for apps installed through Virgil; in a configuration
written by hand you use NixOS's own options.

A few that are worth knowing:

- **Tailscale** runs as a service from then on. To join your network, once:
  `sudo tailscale up`. Its reports to its maker are off.
- **LocalSend** opens port 53317 (TCP and UDP), **Syncthing** 22000 (TCP and
  UDP) and 21027 (UDP), on every network the computer is in.
- **Ardour** finds JACK, from PipeWire, when it is opened from the menu. It
  asks for a buffer of 256 at 48 kHz while it runs; nothing changes for other
  programs. `pw-jack PROGRAM` does the same for another one. With it,
  `security.rtkit` lets sound come before other work.
- **Gqrx** and **SDR++** keep the kernel from taking an RTL-SDR stick for a
  television receiver.
- **Virtual Machine Manager** asks for an administrator's password, because
  whoever may use that service can become root through it. Quickemu needs
  neither.

The sizes in the shop are what an app adds to the disk of a Tlonix computer
that has none of it, from the binary cache's own numbers
([`ci/app-size.py`](ci/app-size.py)).

## The image

`nix build .#iso` gives one file, `result/iso/tlonix-0.3.0-preview-x86_64.iso`,
of about 4.5 GiB (the `image` job prints its size and checksum).
The page for somebody using it is [`docs/install.md`](../docs/install.md);
this is how it is made.

A new image for people: (1) a new version in `iso/live.nix`, `iso/installer`
and `pkgs/cli/tlonix.sh`; (2) once that is in main, `gh workflow run
release-iso.yml -f tag=v<version>`, only with the owner's yes; (3) the links,
the checksum and the sizes on the website, in `docs/install.md` and in
`try/image.go`. Step 3 starts the image from its public address on a real
Windows before the website offers it. The image before stays where it is.

**The system on the stick** (`iso/live.nix`) is NixOS's graphical
installation image without a desktop of its own, plus `tlonix.enable = true`.
So what you try is what the module gives an installed machine, not something
arranged for the stick. It differs in this:

- It logs in by itself as the user `nixos`, who has no password and may do
  anything, as on NixOS's own image. Nothing waits for the network, and no
  SSH server runs.
- Its clock shows universal time (no time zone is set; System Settings can
  set one), and its sky is Greenwich's, because universal time names no
  place. The screen does not lock by itself.
- One file on the desktop, "Install Tlonix".
- The menu it starts with is GRUB's, drawn with a theme of our own
  (`iso/art.nix`): the night's ground, the emblem over the logo, the choices
  in grey and the chosen one in gold. Under the usual line it has two more:
  the newest Linux, for a computer younger than the kernel NixOS stays with
  (what is installed from there keeps it), and plain graphics (`nomodeset`),
  for a screen that stays black. The newest Linux adds about 300 MB to the
  image. That is an estimate: what comes along was packed by itself, and no
  image with it has been built yet.
- It carries what an installed machine is built from: NixOS's source and
  this repository's, a machine as the installer leaves it
  (`iso/installed.nix`), and everything Nix needs to build the parts that
  depend on your answers (the computer's name, your user, language and time
  zone). That is why installing needs no network.
- It is laid out as NixOS's own image is. Under UEFI it is started from a
  USB stick by `live` and from a disc by `install`. The same layout starts
  under BIOS, which no check tries.

**The installer** (`iso/installer/`) is Calamares, taken from NixOS's
packages as it is, started by `tlonix-installer` with settings of our own:

- The pages are welcome, place, keyboard, you, before the disk, disk, summary. NixOS's pages
  for choosing a desktop and for unfree software are left out.
- The disk page opens with "Encrypt system" ticked, LUKS2, and with no
  choice made: nothing is erased without a click.
- The page before the disk is ours (`BeforeTheDisk.qml`): "Erase disk" is the
  one way that was tried. `tlonix-installer` looks with `lsblk` for a disk
  locked with BitLocker, and then the page says that Tlonix cannot be put
  beside it. Calamares does not offer that by itself, and does not say why.
- No swap for hibernation is offered: nobody has tried waking from it.
- No administrator password is set. The person installed for uses `sudo`.
- The computer's name is asked for. NixOS's own installer hides that field
  and calls every machine "nixos".
- Its look is `branding/tlonix/`: the night's colours, the emblem, and plain
  sentences while the disk is written.
- The job that installs is NixOS's own (`calamares-nixos-extensions`), with
  one change, `the-machine-is-a-flake.patch`: beside `configuration.nix` it
  writes `flake.nix` (the file of `distro/template/`, unchanged) and a
  `flake.lock` that names the NixOS and the Tlonix the image was built from,
  and the Loki source that Tlonix pins, and it installs that flake
  (`nixos-install --flake`). The stick carries all three, so that install
  needs no network. Logging in
  automatically, if ticked, is set for the desktop and not for the text
  console, and only if the disk is encrypted. Nix is told to keep copying from the stick's store when there is
  no network (`--option substitute true`: with no network at all it stops
  by itself), and to copy also the small parts that ask to be built on the
  spot (`--option always-allow-substitutes true`: the stick has them, and
  not the tools that make them). Without the two an install with no network
  ends at once.
- It starts through `pkexec` with an action of its own
  (`io.github.bitbaum.tlonix.installer.run`). On the stick, where the user
  may do anything, that asks nothing.

**The lock** (`iso/lock.nix`) is written when the image is built. Built from
a commit, it names that commit on GitHub, so a later rebuild of the
installed machine finds it. An image built from a tree with changes that are
in no commit names the folder it was built from instead, and is for trying
only.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `tlonix.enable` | `false` | The base, and the look unless switched off. |
| `tlonix.look.enable` | `true` | Plasma 6 on Wayland behind SDDM, the sky, the two colour schemes and their timer, the dark panel. `false` keeps your own desktop. |
| `tlonix.sky.location` | `null` | `{ latitude = 38.7; longitude = -9.1; }`, used rounded to 0.1 degree. `null`: the city your time zone is named after. |
| `tlonix.sky.weather.enable` | `true` | The sky shows the real weather, and the clock in the bar starts with it (see the ledger). `false` switches both off for whoever has not chosen in Virgil's Settings, the wallpaper or the clock. |
| `tlonix.sky.look` | `"auto"` | How much of the wallpaper moves, where a person has not chosen: `"full"`, `"calm"`, `"still"`, or `"auto"` (the wallpaper measures the computer and chooses). See "Three looks". |
| `tlonix.printing.enable` | `false` | Print over the network, with no driver for current printers. (On a USB cable: add `services.ipp-usb.enable = true;`, with which the computer also announces its name to the network.) Off until a yes, because finding a printer asks the local network (see the ledger). Virgil asks when you say "print"; the yes is `"printing": true` in `tlonix.json`. |
| `tlonix.ai.local.enable` | `false` | Runs Ollama with `tlonix.ai.local.model`, for Virgil's wishes in your own words. The model is downloaded once, when the system switches. The system's own way, for everyone on the computer; one person gets a model for themselves on Virgil's Models page, without a password (see "How Virgil thinks"). |
| `tlonix.ai.local.model` | a 1.5B-parameter model that can call tools | For wishes neither a setting nor a mood catches. How well and how fast it does: "How Virgil thinks". About a gigabyte on disk. It stays loaded while the computer is on mains power, and ten minutes after the last wish on battery. |
| `tlonix.containers.enable` | `false` | Containers without root: Podman, also as `docker`, with `docker compose` and distrobox. No service runs as root for it and nobody joins a group. On by itself once Docker or Podman is installed through Virgil. |
| `tlonix.boards.enable` | `false` | Tools for Arduino, ESP32, Pico and STM32 boards, and their probes without root. A board's serial port on a USB cable works without it. On by itself once PlatformIO is installed through Virgil. |
| `tlonix.graphics.nvidia` | `null` | NVIDIA's own driver: `"current"` (GTX 16, RTX 20 and newer) or `"older"` (GTX 750, 900, 10). `tlonix doctor` says which, and the line that accepts its licence. `null`: the free driver. |
| `tlonix.firmware.enable` | `false` | Update the firmware of the computer and of what is plugged into it, when you ask: `fwupdmgr refresh`, `fwupdmgr get-updates`, `fwupdmgr update`. Nothing is looked for by itself. In the file Virgil writes: `"firmware": true`. |
| `tlonix.ai.local.gpu` | `true` with `tlonix.graphics.nvidia` | The local model uses the graphics card, through Vulkan. Also for AMD and Intel cards, when you say so. |
| `tlonix.loki.enable` | `false` | Lets a person put this computer on their [Loki](https://loki.orangecat.ch) account with `tlonix-loki sign-in`, so that work can be sent to it from anywhere. See "On your Loki account". |
| `tlonix.loki.url` | `"https://loki.orangecat.ch"` | The Loki it joins. |
| `tlonix.loki.screenHelper` | `false` | Starts Loki Desktop with `--screen-helper` in the graphical session, so that a paired computer can be viewed and controlled from Loki. Needs `tlonix.loki.enable`. See "Remote screen and control". |
| `tlonix.steady.enable` | `true` | The desktop comes before programs, and programs before background builds; memory is kept for it. Out of memory, a program is closed and not the desktop, and Virgil says which. Notes about freezes are kept for `tlonix-steady report`. |
| `tlonix.updates.enable` | `true` | Keeps the machine current by itself: every hour the flake's inputs are updated and, if anything changed, the machine is built in the background and used from the next start (or at once, with "Use it now" in Virgil). Skips a metered connection and a laptop on battery. A build that failed is tried again after a day. `false` leaves updating to you. |
| `tlonix.updates.flake` | `"/etc/nixos"` | The folder with the machine's `flake.nix`. Updated and built as its owner; in a git repository the new `flake.lock` is committed. |
| `tlonix.updates.configuration` | `"tlonix"` | The name after `#` in `nixos-rebuild switch --flake .#<name>`. |
| `tlonix.updates.operation` | `"boot"` | `boot`: the update is used from the next start, or when the person says "Use it now". `switch`: at once, as soon as it is built (services restart under whoever is working). |
| `tlonix.updates.claudeCode` | `true` | `pkgs.claude-code` is Anthropic's newest release, which Tlonix carries and moves every two hours, not the older one in NixOS. Installed only if you install it. |
| `tlonix.updates.desktopApps` | `true` | `pkgs.claude-desktop` and `pkgs.grok-bot` are their makers' newest releases, carried the same way: neither can renew itself on NixOS. Installed only if you install them; for x86_64 computers. |
| `tlonix.guide.enable` | `tlonix.look.enable` | Virgil. `false` removes him: no service, no window, no shortcut. |
| `tlonix.guide.standardApps` | `true` | bitbaum's own apps (Loki, OrangeCat, Heidi and the others) in each person's menu, once. Web apps: nothing is downloaded until one is opened; one that is removed stays removed. |
| `tlonix.keys` | see `distro/keys/scheme.json` | The keys. One definition: Plasma shortcuts, the Meta+K sheet, and the manuals. `tlonix.keys.terminal = "Meta+Return";` rebinds; `null` unbinds. |
| `tlonix.shell.comfort` | `true` | The terminal, for every terminal program: Ctrl+R searches everything typed, Alt+C and `z` go to a folder by a few letters, the prompt shows the folder, the branch and what is not saved, a project's tools appear in its folder (direnv). A person's `~/.bashrc` wins; `tlonix shell plain` is one person's own off. |
| `tlonix.terminalColours` | `"dark"` | `"dark"`: terminals are always dark. `"desktop"`: light while the desktop is light, dark while it is dark. For whoever chose nothing; one person chooses with `tlonix shell colours`. The accent is the desktop's either way. |
| `tlonix.shell.tools` | ripgrep, fd, jq, unzip | The small tools projects and coding helpers expect, beside git. An empty list leaves them out. |
| `tlonix.agents.instructions` | `true` | One short text for coding agents, `/etc/tlonix/AGENTS.md`: what is declared where, how to add a program, what never to do, how to go back. It is made from the system itself and placed where Claude Code, Codex and opencode read instructions for a whole machine. It gives them no right they did not have; `false` leaves it out of those places. |
| `tlonix.tiles.enable` | `false` | Tiles from the first login: windows find their own places. Off or on, Meta+Alt+T changes it, and a person's last choice stays. |
| `tlonix.guide.shortcut` | `tlonix.keys.virgil` | The keys that open and close his window for typing. Same as `tlonix.keys.virgil`. |
| `tlonix.guide.listenShortcut` | `tlonix.keys.virgilSpeak` | The keys that open Virgil already listening: hold them, talk, let go; or press them before and after. `null` in `tlonix.keys.virgilSpeak` for none. |
| `tlonix.guide.altShortcut` | `""` | A second global shortcut for Virgil. Empty: Ctrl+. is not grabbed. |
| `tlonix.guide.provider.kind` | `"auto"` | Who answers wishes he cannot place by name: the local model, else your own key, else your own Claude Code, else none (with a button to choose one). What a person picks on his Models page comes first. Or name one: `ollama`, `api-key`, `claude-cli`, `none`. |
| `tlonix.guide.provider.model` | `null` | The model your own key or Claude Code should use. |
| `tlonix.guide.provider.command` | `null` | Your own Claude Code (`"claude"`), if Virgil may use it. |
| `tlonix.guide.voice.enable` | `false` | Put whisper.cpp's speech model (148 MB) into the system, for a machine that must hear without a download later. Without it, the first press of the microphone in his window offers the choice (see "How Virgil hears"). |
| `tlonix.guide.voice.language` | the system language's code (`"de"` for `de_CH.UTF-8`) | The language he listens for. `"en"` uses whisper.cpp's English model, anything else its multilingual one (also 148 MB); `"auto"` hears which language it is, a second or more slower and less sure on a short sentence. On the same laptop a German sentence of four seconds took 2.1 to 2.8 s with `"de"` and 3.6 to 5.1 s with `"auto"`, in 305 MB of memory. |
| `tlonix.guide.flake.dir`, `.host` | `"/etc/nixos"`, `"tlonix"` | The machine's flake, for system changes. |
| `tlonix.guide.systemSettings` | `null` (the template: `./tlonix.json`) | The file in the flake where Virgil writes, after approval, apps, the local model, the system language and the battery's charge limit. Read by the module: `packages` go into the system, `ai.local` sets `tlonix.ai.local.enable`, `language` sets `i18n.defaultLocale`, and `chargeLimit` becomes a service that writes the limit to the battery at every boot. |

## Your terminal beside Virgil

"Put my terminal next to you" places the terminal in front beside his window
(`guide/server/beside.mjs`); "put them back" undoes it. Any terminal of
`tlonix.terminal` can be placed. With Zellij inside (Kitty, Ghostty) he also
reads it when asked, with what looks like a key or a password hidden, and runs
one line after a yes, in a tab of his own and in the folder of the pane in
front. `TLONIX_GUIDE_SCREEN=0` switches reading and running off with the
screen. He changes the system without a terminal.

## The law, looked up

Asked about rights, duties or deadlines in Switzerland, Liechtenstein or
Luxembourg, Virgil searches Solon (`guide/server/law.mjs`, over
`https://solon.orangecat.ch/api/mcp`, no account) and reads the article before
he answers. Only the search words and the places are sent. It counts as reading
the web: in the same answer he sees nothing more of this computer.

## Loki and OrangeCat in windows of their own

Both menu entries run `tlonix-guide web ID`. While Virgil runs, that opens a
window drawn by his service (`guide/server/ourapps.mjs`, `guide/ui/own.tsx`)
from what the products answer over MCP, with the one sign-in. It asks them for
something when it opens, every three minutes while you look at it, and when you
come back to it. The conversation with Loki is kept on this computer only and
deleted when you sign out. When Virgil does not run, the website opens.

## On your Loki account

With `tlonix.loki.enable = true;` (a new computer has it from the start, and nothing of it runs before this) a person says to Virgil "connect this computer
to my Loki", or presses Connect in Settings, "Virgil and models". He runs the
command below, shows its code in his window and opens Loki; he never sees the
key. Whether the computer is connected he looks up each time. Without Virgil,
once:

```sh
tlonix-loki sign-in
```

It shows a short code and opens Loki. Type the code there and say yes: the
computer collects its own key, which nobody sees or copies. (With `--key` it
takes a key you made in Loki instead.) The computer is
then on Loki's Compute page while that person is logged in here, with its
graphics cards (NVIDIA only: the agent asks `nvidia-smi`) and AI tools.
`tlonix-loki status` says whether it is, `tlonix-loki sign-out` takes it off.

Before a session from Loki starts in a project, the project is kept as it is,
and again each time the session pauses: `tlonix code --undo` in that folder
shows what changed since, asks, and puts it back (the same copies as for
`tlonix code`, and the same limits; commits and what was pushed stay). No
helper in Protected or Locked can reach these copies. A new level of
`tlonix safety` counts for work from Loki at once, or as soon as what is at
work there pauses; `tlonix safety` says so while it waits.

- What runs is Loki's own agent, built from a pinned commit of
  [its repository](https://github.com/bitbaum/loki) (`pkgs/loki`), as the
  person's own service `loki-agent`. It takes only work that names this
  computer, and that work runs as the person: with their files, their AI
  tools and their git.
- It is not started before somebody signs in. It counts as background, so the
  desktop goes first, and a new version is used from the next login, because
  a restart ends the sessions that work in it. `tlonix update` restarts it
  after a switch when it reports no running task; otherwise it says so and
  leaves it.
- It also looks for browsers without a window that a finished job left running,
  used by nothing for an hour. Loki's Inbox names them, and they close after a
  yes there. How they were started stays on the computer. In Protected and
  Locked the agent sees no program outside its box, so it finds none.
- The key is in `~/.config/loki/fleet-runner-token`, readable by that person
  alone. It is not in the configuration, on no command line and in no log.
- Pairing by code also keeps the machine id and the machine key Loki issues,
  in `~/.loki/machine-id` and `~/.loki/machine-key`, mode 0600, written by
  rename. `tlonix-loki sign-out` removes both with the token.
  `tlonix-loki sign-in --repair` asks for a new machine key by code.
- When Loki starts Claude Code in a folder, it marks that folder as trusted
  and adds to the allowed commands in `~/.claude/settings.json`, so that
  nobody has to be there to answer.
- `tlonix.loki.enable = false;` stops and removes the service. Projects and
  the key stay in the home folder; `tlonix-loki sign-out` first removes the
  key too.
- Not together with Loki Desktop on the same user: both read the same key and
  would be two agents for one computer.

## Remote screen and control

**Today.** With `tlonix.loki.enable` and `tlonix.loki.screenHelper = true`,
Loki Desktop runs as the user service `loki-screen-helper` in the graphical
session, started with `--screen-helper` and outside `safety-start`. It is
Loki's own desktop package from the same commit as the agent, with PipeWire
on its library path. It does not start a second agent. `loki-agent` forwards
a remote session to that helper. Pairing by code keeps the machine id and
key the agent reads (since 0.8.110). Firefox on a Tlonix machine sends
`Tlonix/0.1` at the end of its user agent, so
[loki.orangecat.ch/download](https://loki.orangecat.ch/download) can tell
this computer from another Linux.

A laptop that already runs Tlonix gets this only after a Tlonix update,
which its owner approves separately. Until that update, the computer can
stay on the Loki account and cannot open a live session.

**Roadmap** (Tlonix PRD R8): a per-machine ceiling on grants, TPM sealing of
the machine key, one sandboxed unit per task, and a rollback that never
restores revoked grants.

## How Virgil thinks

Settings by name, moods, music and opening an app need no model. For the rest
a person chooses on the Models page of his window: a model on this computer,
their own Claude Code where the configuration names it, or a company with
their own key. Nothing is chosen for them, and no model is in the image.

| On this computer | Download | Memory in use | Offered from | Right | Each | First |
| --- | --- | --- | --- | --- | --- | --- |
| Small (Qwen 2.5 1.5B) | 986 MB | 1.2 GB | 8 GB of memory | 4 of 16 | 4 s | 30 s |
| Able (Gemma 4 E2B) | 4.3 GB | 3.6 GB | 16 GB of memory | 11 of 16 | 7 s | 23 s |

The first of them also fetches Ollama, which runs them (21 MB, 87 MB on the
disk), from nixpkgs' cache; removing the last one removes it. A download needs
2 GB to stay free and goes on from where it was cut short. Both live in
`~/.local/share/tlonix-guide/thinking`.

Measured with `guide/scripts/measure-model.mjs` on a four-core laptop from 2021
(i5-1145G7, 16 GB) in everyday use: Virgil's own prompt and tools, sixteen
wishes that need a model, once each; "each" is the median, "first" the reading
of his instructions after a start. Tried and not offered, for being too slow
there: LFM3 1.7B (3 of 16, 25 s), Granite 4.1 3B (7 of 16, 30 s), Qwen 3 4B
(over 13 s) and Bonsai 2 4B (five minutes to read the instructions).

## How Virgil hears

No speech model is in the image or the system. The first press of the
microphone shows what there is, with the size of each and what suits this
computer; "microphone", typed, opens the same page later.

| Choice | Download | On the disk | Memory in use | Offered from |
| --- | --- | --- | --- | --- |
| English (Parakeet, 110M) | 104 MB | 132 MB | 0.45 GB | 2 GB of memory |
| 25 European languages (Parakeet, 0.6B) | 488 MB | 672 MB | 1.3 GB | 6 GB of memory |
| Nearly every language (whisper.cpp, base) | 148 MB | 148 MB | 0.3 GB | 2 GB of memory |
| Online, your own key (Groq or OpenAI) | none | none | none | any computer |

The first of the two Parakeet models also fetches the engine that runs them
(82 MB, 376 MB on the disk), from nixpkgs' cache; removing the last one
removes it. A download needs 2 GB to stay free, goes on from where it was cut
short, and is checked against a sum in `guide/speech.json`. A model is read
into memory when the microphone is pressed and put away after five minutes.
If online speech fails, a model on the computer answers; what is said to a
model on the computer never goes online.

Measured on a four-core laptop from 2021, from the recording to the words:
0.16 to 0.27 s for a two-second wish with the English model. The model for 25
languages alone took 0.18 to 0.38 s on the quiet machine. Under heavy load
from other programs, the median of 24 to 31 spoken wishes was 0.15 s (English)
and 1.0 s (25 languages) for the model alone, and 3 to 9 s with whisper. The
wishes were spoken by synthetic voices with noise added; 17 of 24 English ones
came out word for word with the small model.

## Everything `tlonix.enable = true` changes

The base:

- Flakes and the `nix` command are switched on (`nix.settings.experimental-features`).
- `/etc/os-release` says `NAME=Tlonix`, `VARIANT=Tlonix` and
  `VARIANT_ID=tlonix`, and the menu the computer starts with names its
  systems Tlonix (`system.nixos.distroName`). It is still NixOS and says
  that too, where programs ask: `ID=nixos`.
- The boot menu keeps the last 15 systems (`configurationLimit`, for
  systemd-boot and GRUB, whichever you use), so a small boot partition does
  not fill up. Your own number wins.
- Git (`programs.git.enable`) and the tools in `tlonix.shell.tools`;
  `~/.local/bin` is on `PATH`; an SSH key with a passphrase asks once per
  login (`programs.ssh.startAgent`, and `AddKeysToAgent` for every host,
  last in the file so that a person's own block wins).
- A program that is not free software is allowed only if its name is in the
  list `unfree` of the file Virgil writes (`tlonix.guide.systemSettings`),
  which he does in the same step, and with the same yes, as installing it.
  The list starts empty.

The look, unless `tlonix.look.enable = false`:

- Programs built for any Linux start: `programs.nix-ld` with the libraries
  AppImages may count on, AppImages themselves (`programs.appimage`, by
  opening the file), and `/bin/bash` for scripts that name it. A program
  from elsewhere is as trustworthy as where it came from; NixOS refused it
  for a missing file, not for safety.
- Bluetooth's service (`hardware.bluetooth.enable`), which does nothing on a
  computer without it.
- A serial port on a USB cable (`ttyUSB*`, `ttyACM*`: Arduino, ESP32) belongs
  to the person at the screen, by systemd's own rule for cameras. No group.
- Carlito and Caladea, which have the widths of Calibri and Cambria.
- JetBrains Mono for code (`fonts.fontconfig.defaultFonts.monospace`, and the
  fixed font in System Settings), and Nerd Fonts' symbols for the pictures
  that tools in a terminal draw.
- Plasma 6, the SDDM login screen on Wayland, and Plasma on Wayland as the
  session offered first.
- Two packages in the system: the sky (`com.tlonix.sky`) and the look (the
  colour schemes Tlonix Day and Tlonix Night, and the program
  `tlonix-look`). Neither puts a file into a folder of Plasma's own: see
  "Known limits" for why that matters.
- **The wallpaper, once per desktop.** The first time `tlonix-look` meets a
  desktop (when a person first logs in, when a screen is added), it asks the
  running Plasma to give it the sky if it still shows Plasma's default
  picture. A wallpaper somebody chose is never replaced, and no desktop is
  offered the sky twice.
- **The colours, every ten minutes.** A timer in each person's session runs
  `tlonix-look`: Tlonix Day while the Sun is more than 3 degrees above the
  horizon, Tlonix Night otherwise. It only acts while the colour scheme is one
  of those two (or Plasma's untouched default). Choose any other scheme in
  System Settings and it leaves the colours alone until you choose a Tlonix
  one again.
- **The terminals, in the same colours.** `tlonix-colours` runs at login and
  whenever the desktop's colours change (systemd looks at `kdeglobals`;
  nothing runs in between). It gives kitty, Ghostty, Alacritty, WezTerm and
  Konsole the desktop's accent, made lighter or darker where it could not be
  read, and, if you ask for it (`tlonix shell colours desktop`), a light
  ground by day. Open windows change too; Konsole's do when the next one is
  opened, and it has no place for the accent. After a change kitty's text is
  back at the size in its settings. zellij, the prompt and fzf take the
  terminal's colours, so they change with it. Every colour is checked at
  4.5:1 against its ground when Tlonix is built (`distro/pkgs/look/terminal.json`),
  except the night's black, which is a ground itself.
  A terminal's settings file of your own wins and is never written to;
  Ghostty, Alacritty and WezTerm then take nothing of ours.
- **Everything else, in the same colours.** Programs of KDE and Qt, and those
  of GTK, take light or dark and the accent from Plasma, as on any Plasma
  desktop. The line around the window in use (tiles) is the accent. What has
  colours of its own keeps them: Neovim asks the terminal whether its ground
  is light and uses its own scheme for it; VS Code stays as it is unless you
  switch on "Window: Auto Detect Color Scheme" in its settings. Tlonix changes
  neither.
- **The start**: the emblem on black in place of lines of text, the disk's
  passphrase asked there, and two seconds for the list of earlier versions
  (Plymouth, the kernel's word `quiet`; `boot.plymouth.enable = false;` leaves
  both out). (`distro/pkgs/start`)
- **A screen plugged in later** gets the sky, and a bar like the one that is
  there, once per screen (`tlonix-look --screens`, started by a script inside
  KWin, `distro/pkgs/look/screens`). A bar you take away stays away.
- **Where there is a touch screen, keys to tap**: Plasma's own on-screen
  keyboard, at the login and, set once per person, on the desktop and the
  locked screen. A computer without a touch screen does not start them. The
  picture turns with the device where it has a sensor for that.
- **The surface of the panel and of what opens from it**: dark glass with a
  hairline of light (`com.tlonix.glass`), by day as well. Yours to change
  afterwards (System Settings, Plasma Style).
- **The person's language**: Tlonix's own login, locked screen, launcher,
  notices, player, clock, settings page, sheet of keys (`tlonix-keys`) and menu entries speak English,
  German, Spanish, French and Brazilian Portuguese, whichever comes first in
  the system's or the person's settings. The login takes the system's
  (`i18n.defaultLocale`). In any other language they are English. The one table
  is `distro/pkgs/desktop/shared/words.json`. Virgil's own window is English, and
  so are his page of the keys, which Meta+K opens while he is running, the line
  the launcher says about a program that is not here yet, and the `tlonix`
  command.
- **The launcher** (`com.tlonix.launcher`, the emblem in the panel or the Meta
  key): your own row of programs, everything else by name, and one line to
  type in. Letters find programs, settings, recent files and sums; a sentence
  goes to Virgil (`tlonix-guide ask TEXT` does the same from a terminal).
  Nothing typed there is sent to a search engine.
  What was open last stands on the first page as "Lately", one row of files;
  Plasma keeps that list on this computer only, and System Settings, Recent
  Files, stops or forgets it.
  An app that is not here but that Virgil knows (`guide/apps.json`: "telegram",
  "word", "photoshop") is offered as "Get …"; it opens his card with the ways
  to have it, with no AI model, and nothing is installed before a yes.
- **Plain names.** Plasma's programs are called what they are: Files, Pictures,
  Documents, Text Editor, Music, Archives, Screenshot, Calculator, Videos; in
  other languages, the program's own translated kind. Dolphin, Gwenview and
  the rest are found by their own names too. Out of the menu, but still there
  as commands: Konsole, kitty and Zellij (Terminal is one of them), KWrite, the
  crash viewer, KDE's help center, the menu's editor, the wallet manager, the
  info center (System Settings, About this System). (`distro/pkgs/names/plain-names.py`)
- **A film, a sum and an alarm**: a video player (Haruna, which also opens
  video files), a calculator (KCalc), and KClock, whose service rings the
  alarms and timers of the clock in the bar. `tlonix.basics = [ ];` leaves
  them out, or list others; a list of your own replaces all three.
- **One family of icons** for all of these (`icons/make-icons.py`), and one
  typeface, Inter, in the bar, the menus and the windows.
- **The notices** (`com.tlonix.notices`): what programs tell you, as cards at
  the upper right, with their buttons and a line to answer in; kept in the
  tray afterwards; quiet for an hour, until morning, or until you say so. The
  rules per program are still in System Settings, Notifications.
- **What plays** (`com.tlonix.playing`): its name in the bar, with pause beside
  it; a click opens a small window with back, next, how far it is, and the way
  to the program. It works for every program that tells the desktop what it
  plays (MPRIS): a browser too. With nothing playing it is one quiet play sign, and a touch
  starts the music of the World on the screen (`tlonix-world-music`; without
  Klangy's package it is not there). No window opens: a small program plays
  Klangy's recordings, chosen for the World and the hour. Paused for ten
  minutes it ends, and goes on from the same second when you press play. The
  desktop's menu (right click) has it too, and Klangy, opened meanwhile, goes on
  with the same piece. The bar asks
  nobody on the network for anything, so a cover that is only on the network
  is not shown.
- **The clock** (`com.tlonix.clock`): the time and the date in the bar; a click
  opens today. First what there is to know: the alarm or timer that comes
  next; the coding helpers that are open in a terminal, by folder, with a way
  to each; the messages nobody has read. Claude Code says of itself whether it
  works or waits for you, in a file it keeps under `~/.claude/sessions`; of
  the others it is only said since when they are open. Then the sound, the
  light of each screen, Wi-Fi, Bluetooth, an hour of quiet, and how much of
  this computer helpers may reach; what a computer does not have is not
  there. Below, one at a time: the month, the weather for today and the next
  four days, alarms, timers, other cities, and news. Alarms and timers are kept and rung by
  KClock's own service, so they ring with the panel closed (not with the
  computer asleep or off). Other cities have the names Plasma's own clock
  gives them in the system's language. There is no news before somebody adds the address
  of a feed. Without KClock (`tlonix.basics`) the alarms are not there and the
  rest is. `checks.<system>.clock` gives every command to the real service.
- **The on-screen displays**: the volume, the light and the like on one line of
  glass, the Moon on it fuller the more there is.
- **The locked screen** says how many helpers wait for you, how many are at
  work and how many messages came: three numbers, never a name or a word of
  what was said. The desktop counts them while the screen is locked and leaves
  them in `$XDG_RUNTIME_DIR/tlonix-waiting.ini`; the locked screen reads that
  file and starts no program. With the field for the password it also shows what plays, with a
  pause, and the battery.
- **The idle screen**: after five minutes without a hand on the computer, the
  hour in front of the sky, and every five minutes the next World. For its
  first minute any key or movement brings the desktop back; after that it is
  the locked screen and asks for the password. Plugged in, the display stays
  on for it for ten minutes; on battery for one. To change it:

  ```nix
  tlonix.desktop.settings = {
    kscreenlockerrc.Daemon.Timeout = 10;     # minutes until it comes
    kscreenlockerrc.Daemon.LockGrace = 0;    # seconds without a password
    kscreenlockerrc."Greeter][LnF][General".worldMinutes = 0;  # stay in one World
  };
  ```

  A desktop from before these parts gets them once, in the places Plasma's
  had; a menu you put there yourself is left alone. `tlonix-look --leave`
  puts Plasma's own back.
- Sound is moved on time while the processor is busy (`security.rtkit`), and
  films are decoded by an Intel graphics chip where there is one
  (`intel-media-driver-free`; nothing happens without such a chip).
- Two services that NixOS's Plasma module would switch on are left off,
  because they use the network without being asked each time (see the
  ledger below): `services.geoclue2` and `services.fwupd`. One line each in
  your configuration switches them on.
- **Tiles** (Meta+Alt+T, `tlonix-tiles on|off|toggle|status`): windows find
  their own places, one big and the others beside it. Meta+Alt is for
  windows: with the arrows, go to the one there; with Shift too, swap places;
  with Ctrl too, wider and narrower. Meta+Alt+Return makes this one the big
  one, Meta+Alt+F lets it float, Meta+Alt+N is the next arrangement. The
  arranging is [Krohnkite](https://codeberg.org/anametologin/Krohnkite)'s, a
  script inside KWin (`distro/pkgs/tiles`), with our keys instead of its own
  and without its icon installer, which writes into the home folder. A line
  of gold (`Edge.qml`) shows which window has the keyboard.
- **Desktops and windows by key** (`distro/pkgs/keys/windows.js`, a script
  inside KWin). Four desktops in one row from the start
  (`tlonix.desktop.settings.kwinrc.Desktops.Number`; who has desktops already
  keeps them). Meta+Ctrl+1 to 4 goes to one, Meta+Alt+1 to 4 sends the window
  there; a fifth desktop gets the fifth key. KWin compares the character a key
  gives, not its place: on a German keyboard the numbers are as they are, on a
  French one, where they need Shift, so do these keys (as Plasma's own Meta+1
  does). Meta+Alt+M is full screen. Meta+Alt+O keeps a window on top and on
  every desktop, out of the tiles, until it is pressed again.
- **A terminal over everything** (Meta+Ctrl+Return): kitty's quick access
  terminal, with a zellij session of its own, `drop-down`; the key hides it
  and what runs in it goes on. It stays on the screen it first came on. Only
  with `tlonix.terminal = "kitty-zellij"`; other terminals leave the key free.
- **zellij in Tlonix's colours at every start** (`distro/pkgs/zellij`): by
  itself it writes a settings file into the home folder at its first start and
  reads only that one from then on. Ours is told which file to read, so it
  writes none; a file you write yourself is used instead of ours.
- **Pictures that can be read** (`distro/pkgs/spectacle`): the button "Extract
  Text" in Plasma's screenshot program reads English, German, Spanish,
  French, Italian and Portuguese, and starts with English and the language of
  `i18n.defaultLocale`. NixOS builds the program without a language; ours is a
  copy with the languages put in, not a new build, and the same one on every
  computer, so that an installation without the internet has it. For three minutes after a text was read the program
  waits behind its notice, and in the next picture the first drawing of a part
  does not take: draw it again (Spectacle 6.8.4, not ours).
- **A plain desktop, should ours not start** (`tlonix-desktop-rescue.service`):
  when Tlonix's desktop falls three times in a minute, systemd stops trying,
  and the screen would stay black. Then Plasma's own shell starts under the
  name `com.tlonix.rescue`, with Plasma's widgets only and a layout made new
  each time, and a notice says what it is. The person's panels are not
  touched; the next login tries Tlonix's own again.
- **When the computer struggles** (`tlonix.steady.enable`): the desktop's place
  in the queue before programs and builds, memory kept for it, compressed
  memory (zram), systemd-oomd for programs (at half of the time spent waiting
  for memory; builds at 40 %), a disk queue that knows who comes first, a
  restart 20 seconds after the kernel itself has crashed (`kernel.panic`), and
  the service `tlonix-steady`, which looks every ten seconds. See "When the
  computer struggles".
- A warning at build time when the machine has no place to draw a sky for.
- **Updates, every hour** (`tlonix-update.service`, unless
  `tlonix.updates.enable = false`): `nix flake update` in `/etc/nixos`, then
  a build of the machine in the background, installed for the next start
  when anything changed: NixOS, Tlonix's `stable` channel, or the machine's
  own description (so a change written there needs no `nixos-rebuild`).
  `tlonix update` does it at once, without a password. Nothing changes under the
  person working: Virgil says once that an update is ready and what is in it,
  with "Use it now" (`tlonix-update-apply.service`, which anyone at the
  machine may start through polkit; it switches to what the next start would
  use anyway) and "At next restart". A failed build changes nothing and is tried
  again after a day, or when something newer is there; every
  earlier version stays in the boot menu. It waits while the connection is
  metered or the laptop is on battery. When a metered connection has held
  them for a day, Virgil says so once and offers "Get them now"
  (`tlonix-update-now.service`). `journalctl -u tlonix-update` says
  what it did.
- **An update that does not go on says so.** `tlonix status` and `tlonix
  doctor` give the reason in plain words. A notice says it once: a failure
  after a day, waiting after three.
- **A new version that does not start goes back by itself**, with
  systemd-boot: after three starts that did not get as far as the login, the
  start menu takes the one before, and a notice says so. Switching the
  computer off three times at the passphrase counts as well. GRUB does not
  count; there you choose the earlier entry yourself.
- **Earlier versions are swept once a week** (NixOS's `nix-gc`). The one that
  runs, the newest three and everything younger than two weeks stay.
  `nix.gc.automatic = false;` leaves the sweeping to you.
- **A fingerprint reader** unlocks the locked screen, once a finger is added
  in System Settings. The login and `sudo` still ask for the password.
- **The `stable` channel.** The template follows the branch `stable`, which
  only moves to a commit of `main` after the distro checks (the desktop in a
  virtual machine among them) passed on it. A machine that wants every
  change at once can follow `github:bitbaum/tlonix` instead.

Virgil, unless `tlonix.guide.enable = false`:

- The `tlonix-guide` program, a desktop entry ("Virgil"), and a user service
  in each person's graphical session. It runs as that person, never as
  root, listens on `127.0.0.1:7717` and a socket in their runtime directory,
  each behind a key made at every start, and opens a hidden window that
  Meta+Space shows.
- **Moods**: about forty everyday wishes ("autumn", "focus", "movie night"),
  each a few catalogue values at once, in `guide/moods.json`, with words for
  them in English and, through its `i18n` field, German, French, Spanish and
  Portuguese. They are matched in the window like settings, with no model,
  and applied as one preview: one Keep, one Undo, "a bit less" and "a bit
  more" scale the whole bundle. Settings that write different files are
  applied side by side; one the machine lacks is left out and named.
- **Language and region, power, displays.** The system language and the
  charge limit are system changes. Formats (dates, numbers, units, paper) are
  each person's, in `plasma-localerc`, read by apps at the next login, in
  any language the system has generated (its own language among them;
  metric units and A4 always). The power mode goes through power-profiles-daemon;
  the battery card reads UPower. Resolution, refresh rate and a second
  screen go through `kscreen-doctor`, and each goes back by itself after 15
  seconds unless "Keep this display setup?" is answered. A setting the
  machine lacks (no battery, no second screen, no Wi-Fi radio, no Bluetooth
  controller) is not offered.
- **Settings**, in the side bar of the window, has every setting the machine
  has in eight areas, and searches them and KDE's own pages.
- **Desktop settings are each person's own**: Keep (or closing the window) writes
  `~/.config/tlonix/settings.json`, and the service applies it at every
  login. Undo of a kept change is one more line in
  `~/.local/state/tlonix-guide/history.jsonl`; nothing is erased.
- **System changes** (an app; the local model; the time zone) are proposed as
  one exact edit, built from a copy of `/etc/nixos` with nothing switched,
  and on Approve, `run0` asks for the password, puts the one file in place
  after checking it is the one that was built, and switches to exactly the
  system that was built.
- The first time the window opens (by itself, ten seconds after a person's
  first login), a card with one sentence and three things to try. One tap
  removes it for good.

- A timer and a service in each person's session, `tlonix-backup`, which do not
  start before that person has run `tlonix backup setup`.

Nothing else. In particular: no user, no group, no password, no sudo rule,
no firewall rule, no kernel setting but the two of the freeze protection
(`vm.swappiness`, `kernel.panic`), and no package that is not free software
(the test machines are built with unfree packages refused, which is NixOS's
default, so one in the closure would stop the build).

## The place

The sky is drawn for one place. It comes from the first of these that gives
one:

1. `tlonix.sky.location`, or what a person sets in the wallpaper's settings.
2. The city the system's time zone is named after. The table is made at build
   time from the tz database (`zone1970.tab`, `zone.tab` and the old names
   that point at them: 549 zones) and rounded to 0.1 degree. Nothing is asked
   and nothing is looked up on the network.

A time zone that names no city (`UTC`, `Etc/GMT-3`) gives no place. Then
nothing is guessed: the wallpaper says that it has no place instead of
drawing somebody else's sky, `tlonix-look` changes nothing, and the build
prints a warning telling you to set `time.timeZone` or `tlonix.sky.location`.

A place is never kept more exactly than 0.1 degree, a cell about eleven
kilometres wide, whatever you write.

## The Worlds

Under the sky stands a World: a lake of stars under old firs, a forest whose
trees are neurons, a cathedral of bone and chrome, a garden of glass
lattices, a garden of forking paths, a dome on a dry lake bed, a wheel of
light over the sea, the Library of Babel, a playground nobody came back to.
Each has a name, a line and a haiku. Each is one program for the
graphics card, lit by the sky above it: its shadows fall away from the Sun
that is drawn, its water mirrors the Moon at tonight's phase, and when
Open-Meteo reports rain it is wet.

- **Today's World is drawn by lot from the date**, the same on every Tlonix
  desktop and on the website, and it changes at midnight, Greenwich time. The
  rule and the list of Worlds are the website's own, copied here
  ([`worlds/`](worlds), by [`worlds/sync.sh`](worlds/sync.sh)); the `worlds`
  check runs both copies of the rule over every day of four years and fails
  if they ever name different Worlds.
- **In the wallpaper's settings** you choose "Today's World", one World for
  good, or "No World": the sky alone.
- **Worlds made on this computer** (ask Virgil: "make me a lighthouse on a
  frozen sea") stand in the wallpaper's settings beside ours. They can be
  chosen, and are never the World of the day.
- **The emblem is the door.** The small turning figure in a quiet corner of
  the desktop answers the pointer (its rings turn a quarter further, slowly,
  and a faint gold comes up behind it), and a click on it goes to the next
  World: its rings open from where it stands and the new World is seen
  through them, a second and a half, under the same sky. The same wish, other
  ways: Meta+Shift+W (the key can be changed in System Settings, Shortcuts,
  "Another World"), "Another World" in the desktop's right-click menu,
  `tlonix-sky world next` or `tlonix-sky world babel` in a terminal, and a
  word to Virgil ("take me to another world", "the Library of Babel").
  Every screen goes along, and the emblem stands in the same place on each.
  A World reached through the door is for that day: the next day brings its
  own again. One chosen by name (in the settings, in a terminal, by a word to
  Virgil) stays. Resting the pointer on the emblem goes nowhere. With animations switched off in System Settings,
  and in the look Still, it is a plain cross-fade. The emblem can be hidden
  in the wallpaper's settings; the other ways stay.
- **The light is one model in two places.** The website computes a World's
  light in a browser, the wallpaper in Qt's own engine; the `worlds` check
  gives both the same 200 random skies and compares every number.
- **Among the stars, now and then, a molecule**: thirteen real structures,
  drawn flat as a chemist draws them, as faint as a constellation. One at a
  time, and only in a gap between the real figures: it never crosses one. It
  keeps its shape and its place among the stars, so it moves only as they do,
  and after ten to twenty minutes it fades. No name is written under it, as
  none is under a constellation; the website says both when pointed at.

How often it draws, because a wallpaper is on all day: in calm weather a
World is drawn as seldom as its own slow motion allows, between 2 and 12
times a second (the Library's lamps need 2, the Neuron forest's pulses 12); 20 times in a strong
wind. Rain and snow fall 30 times a second in front of it, or as often as the
computer keeps up with (20, 15, 10, 6 or 4), while the World behind them is
drawn 8 times and kept as a picture in between. Nothing is drawn when nothing has changed. A World is
drawn at one of four levels: half of the screen's pixels each way (put on the
screen softly, so that it looks like mist and not like steps), three quarters,
every pixel, or more than the screen has, so that no edge shows a step. The
wallpaper measures the computer it is on to choose the level and the pace.
All screens of a computer show the same level: the largest is asked, the
others follow. A World that moves four times a second only has to come easily
at that pace; until 26 December 2026 it had to come thirty times, and laptops
with several screens drew it coarsely for nothing. What was found out is kept
for the next start, and measured again. It stops moving the World only as a last
resort: see "How it measures" under "What it costs". That is the look Full.

### Three looks

Tlonix must not need a new computer, so how much of the wallpaper moves is a
choice with three answers, and the picture is the same in all of them.

- **Full**: the World is alive, as above.
- **Calm**: the World is a picture, drawn again when the sky over it has
  changed (once a minute, and when the weather does). The sky goes on: its
  stars turn and its clouds drift, redrawn twice a second in calm weather
  (8 in a strong wind, 15 in rain or snow),
  and rain or snow falls in front of the picture.
- **Still**: one picture of sky and World, made again every five minutes.
  Nothing moves and nothing is drawn in between.

Left alone (`auto`), the wallpaper chooses: Still where there is no graphics
card, Calm where the World twice came too slowly to move (measured again
later), Full everywhere else. A look chosen by name is kept whatever is
measured. It is chosen in the wallpaper's settings ("Look", which also says
what Automatic chose and why), with `tlonix-sky look calm`, by asking Virgil
("calm wallpaper", "make it lighter on this computer", "this computer is
slow"), or for a whole machine with `tlonix.sky.look`. The journal says
which look a desktop has and why (`journalctl --user -b | grep "the look
is"`). What each costs is under "What it costs".

## Network ledger

This is every network connection made by **Tlonix's own code**: the module,
the wallpaper, `tlonix-look` and the installer. It is not a statement about
every package on a NixOS machine: NixOS, Plasma and the programs you install
make their own (the clock is set over the network, Nix downloads packages
when you ask it to build, a browser does what browsers do). Those belong to
the projects that make them.

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| The wallpaper | `https://api.open-meteo.com/v1/forecast` | Every 15 minutes while it is shown, and 2 seconds after its place changes | The place rounded to 0.1 degree, and the names of four values it wants back (temperature, weather code, cloud cover, wind). As with any connection, the server sees the address the request comes from. | `tlonix.sky.weather.enable = false`, or "Weather from the internet" on Virgil's Privacy page (sky and clock at once), or "Show the real weather" in the wallpaper's settings |
| The clock in the bar | `https://api.open-meteo.com/v1/forecast` | When its panel is opened, at most every 15 minutes | The place rounded to 0.1 degree, and the names of the values it wants back. The server sees the address the request comes from. | "Turn off" in the panel, "Weather from the internet" on Virgil's Privacy page (sky and clock at once), or `tlonix.sky.weather.enable = false` for whoever has not chosen |
| The clock, with news you added | the addresses you typed in; when one is a paper's own page, the feed that page names; none to begin with | When its panel is opened, at most every 30 minutes | Nothing but the request; each site sees the address it comes from | Remove the feed in the panel |

Virgil connects to his own service on `127.0.0.1` and, with the local model
on, to Ollama on `127.0.0.1`: neither leaves the machine. His window may
connect to nothing but his service (its content security policy says
`connect-src 'self'`). He goes beyond the machine only if you set that up:

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| Virgil, with your own key | `https://api.anthropic.com/v1/messages` | Each wish he cannot place by name, only if a key is in your keyring and `tlonix.guide.provider.model` is set | What you typed or said (as text), any picture or file you attached to it, the names and values of the settings he reads or changes, what the page of Settings you ask from shows, and what he reads to answer: how the computer is doing with the last 25 error lines of its journal, the configuration (secret values taken out) with its list of changes, and a picture of the window or screen when your words are about what is on it | Remove the key (`secret-tool clear service tlonix-guide provider anthropic`), or `tlonix.guide.provider.kind = "ollama"` or `"none"` |
| Virgil, with an OpenAI-compatible key | `https://api.openai.com/v1`, `https://openrouter.ai/api/v1`, `https://api.groq.com/openai/v1`, `https://api.deepseek.com/v1`, `https://generativelanguage.googleapis.com/v1beta/openai`, or your configured `TLONIX_GUIDE_OPENAI_URL` | Each wish he cannot place by name, only if you supply a key (`secret-tool` provider `openai` or provider env var) or point at a local loopback server | What you typed or said (as text), any picture or file you attached to it, the names and values of the settings he reads or changes, what the page of Settings you ask from shows, and what he reads to answer: how the computer is doing with the last 25 error lines of its journal, the configuration (secret values taken out) with its list of changes, and a picture of the window or screen when your words are about what is on it | Remove the key (`secret-tool clear service tlonix-guide provider openai`) / unset the env var, or set `tlonix.guide.provider.kind = "ollama"` or `"none"` |
| Virgil, with your own Claude Code | whatever your Claude Code calls | As above, with `tlonix.guide.provider.command` set | As above, under your account | Leave `tlonix.guide.provider.command` unset |
| Virgil, with your ChatGPT plan | `https://auth.openai.com` for the sign-in, `https://api.openai.com/v1` for the answers. `https://chatgpt.com/settings/usage` is only a link you can open | Only after you pressed "Continue with ChatGPT" and said yes in your browser: at the sign-in, to renew it, when the page Models opens (which models your plan has), then each wish he cannot place by name | As above, under your ChatGPT account, and a random number for this computer, made at the first sign-in. The sign-in is kept in your keyring (`secret-tool`, provider `chatgpt-plan`). | "Sign out" under Models, or disconnect Virgil in ChatGPT's settings |
| Virgil, with free models online | `https://openrouter.ai`: its sign-in page in your browser, once for the key, and `https://openrouter.ai/api/v1` for the list of models and the answers | Only after you pressed "Continue with OpenRouter" and said yes there: when he starts and when the page Models opens (which free models there are), then each wish he cannot place by name | As above, under your OpenRouter account. The company that runs a free model may keep what you say and learn from it. The key is kept in your keyring (`secret-tool`, provider `own-openrouter`). | Choose another model, or end the key on your page at OpenRouter |
| Virgil, with a key you gave him in his window | the company you chose there (OpenRouter, OpenAI, Anthropic, Google, Groq, Mistral, DeepSeek, xAI, Together or Cerebras), at the address `@bitbaum/ai-kit` lists for it | To check the key: when you paste it, when you save, and when you open its form again; then each wish he cannot place by name | As above. The key is kept in your keyring (`secret-tool`, provider `own-…`). | "Remove" in the same window |
| Virgil, when you get a model that thinks on this computer | `registry.ollama.ai` and the storage it points to (the model), `cache.nixos.org` (Ollama, which runs it) | When you press Get on the Models page; again only if a download was cut short | Which model. Nothing you say: with a model on the computer, it never leaves it. | Do not get one; Remove on the same page |
| Virgil, telling what AI you have and what it costs | `https://openrouter.ai/api/v1/key` and `https://api.deepseek.com/user/balance`, each only if you gave him a key for it | When you press "What I have, what it costs, and what else there is" on the Models page, and again when a plan or a key was added or removed there | Your own key, to the company it is from: it is the question what is left on it. Prices and other offers come with Virgil and are asked of nobody. | Do not open it, or remove the key |
| Virgil, comparing online models | `https://openrouter.ai/api/v1/models`, a public list | When you press "Compare online models by price", at most once an hour | Nothing about you or the computer: the same request from everyone, without a key. OpenRouter sees the address it comes from. | Do not open the comparison |
| Virgil, when you get a speech model in his window | `github.com` (the two quicker models) or `huggingface.co` (whisper), and `cache.nixos.org` (the engine for the quicker ones) | Once, when you press Get; again only if a download was cut short | Which file. Nothing you say: with a model on the computer, speech never leaves it. | Do not press Get; "Remove" gives the space back |
| Virgil, with online speech chosen | `https://api.groq.com/openai/v1` or `https://api.openai.com/v1`, whichever you gave a key for | Once to check the key, then each time you use the microphone | The recording of what you said, and the language. The key is kept in your keyring (`secret-tool`, provider `speech-…`). | Use a model on the computer, or remove the key, in the same window |
| Virgil, for the World of a past evening | `https://api.open-meteo.com/v1/forecast`, or `https://archive-api.open-meteo.com/v1/archive` for one long ago | When you ask him for such a World and do not say what the weather was | The day, the place rounded to 0.1 degree, and the names of three values. The server sees the address the request comes from. | "Weather from the internet" on Virgil's Privacy page |
| Virgil, asked for music | `https://de1.api.radio-browser.info`, or `https://all.api.radio-browser.info` when that does not answer (a free directory of radio stations), then the station it finds | When you ask for music that is not in Klangy, or for another station | The kind of music you named; the station sees the address the request comes from, like any listener | Do not ask for it; "Stop" ends it |
| Virgil, looking something up | the search of the model's company (Anthropic, Claude Code), else Wikipedia and `https://api.gdeltproject.org`; then the pages he reads | When you ask for something he has to look up, with a model online | The search words; a page sees the address the request comes from, and no sign-in | Do not ask for it; a model on this computer does not search |
| Virgil, asked about the law | `https://solon.orangecat.ch` | When you ask about a right, a duty or a deadline in Switzerland, Liechtenstein or Luxembourg, with a model online | The words he searches for, whose law it is, and which article he reads; no account and no sign-in. He is told never to put names in the words. | Do not ask for it; a model on this computer does not look it up |
| Virgil, signed in to your account | `https://orangecat.ch`, `https://loki.orangecat.ch` | Only after you signed him in: when you ask about your calendar, to-dos, bots or projects | What the question needs, or the entry you asked for | Sign out in Settings, "Virgil and models" |
| The windows of Loki and OrangeCat | loki.orangecat.ch, orangecat.ch | While one is open and you are signed in: when it opens, every three minutes while you look at it, and what you do in it | What that window shows, asked with your sign-in; what you type or press there | Sign out |
| Virgil, once you connected your mailbox | your mail company's own servers (for Gmail `imap.gmail.com` and `smtp.gmail.com`, for iCloud `imap.mail.me.com` and `smtp.mail.me.com`, for Fastmail `imap.fastmail.com` and `smtp.fastmail.com`, else the two you typed) | When you connect it, when you ask about your mail, and when you say yes to one he wrote. "Make one" opens your company's page in your browser (`myaccount.google.com`, `account.apple.com`, `app.fastmail.com`) | Your address and the password made for Virgil, over an encrypted connection; a mail you said yes to. What he reads goes on to the model you chose | Settings, Virgil and models: Disconnect |
| Virgil, once you connected a calendar | the calendar's own private link (for Google `calendar.google.com`) | When you connect it, and when you ask about your appointments, at most every two minutes. A new appointment opens as a filled-in page of Google Calendar in your browser, where you press Save | The link itself; of a new appointment what you asked for. What he looks up goes on to the model you chose | Settings, Virgil and models: Disconnect |
| Virgil's own browser | the public websites he uses for you, never this computer or your home network | When you ask for something a page must be used for, with a model online | What he types: search words, and whatever else you said yes to | Stop in his window; do not ask for it |

Virgil's list of apps (`guide/apps.json`) holds the addresses of each app's
own page and of the web apps he can add (WhatsApp Web, and bitbaum's own).
He opens one only when you ask for it by name ("open SoundCloud") or click
it: in your browser, or in a window of Virgil's own program.

Keeping the machine current, unless `tlonix.updates.enable = false`:

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| Updates (`tlonix-update.service`) | `github.com` / `api.github.com` (the newest commit of NixOS and of Tlonix), then, for what changed: `cache.nixos.org` (the packages), `registry.npmjs.org` (the parts of Virgil), `raw.githubusercontent.com` or `cdn.jsdelivr.net` (the languages the screenshot tool reads), `download.nvidia.com` (NVIDIA's driver, with `tlonix.graphics.nvidia`), `downloads.claude.ai` (Claude Code, and Claude for the desktop) and `downloads.cursor.com` (Grok Bot), each only if you installed it | Every hour, on mains power and an unmetered connection | Which commits and packages it asks for. Nothing about you or the machine beyond what any download shows. | `tlonix.updates.enable = false` |

Containers, after a yes (`tlonix.containers.enable`, off by default): Podman
fetches the images you name, from `docker.io` when you name no other place.

Apps from the table above are other people's programs, and what they call is
theirs. Three things are set here: Tailscale's log to its maker and
PlatformIO's reports are off, and Syncthing starts with your session, where by
its own default it asks its project's servers for your other devices.

`tlonix backup` opens no connection: its drive is one you plug in.

A project's own tools, after `tlonix env` or `tlonix new`:

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| Nix, for a `shell.nix` that `tlonix env` wrote | `cache.nixos.org` (the tools); `github.com` (the package set) only where that commit is not on the computer | When you first enter the folder after `direnv allow`, or start `tlonix code` in it; the package set also when you name a package to `tlonix env` | Which packages it asks for | Do not run `direnv allow`; `direnv deny` takes it back |

What the tools fetch once they are there (uv, pnpm, cargo) is theirs.

A program for once, and a coding helper with a model on this computer:

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| Nix, for `tlonix try` | `cache.nixos.org`; for a closed program or one that has to be built, also where its maker keeps it | When you type it, for what is not on the computer yet | Which packages it asks for | Do not use it |
| `tlonix code --here` | Ollama on `127.0.0.1`, or where you set `OLLAMA_HOST` | When you type it | Which model; after that the helper sends Ollama what you write | Do not use it |
| A coding helper in Protected (`tlonix safety`) | `https://github.com`, `https://api.github.com`, `https://uploads.github.com`, and where GitHub sends it on to for a file | When the helper uses `git` or `gh`, and you are signed in to GitHub with `gh` | What the helper sends, with your sign-in added on the way to GitHub only; the helper does not see the key. What else a helper sends, it sends by itself: the network stays open to it | Sign out: `gh auth logout`; or choose Locked |
| Ollama, asked by `tlonix code --here` | `registry.ollama.ai` and the storage it points to | Only after your yes, when no model here can write code | Which model | Answer no |

Klangy, when you play something:

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| Klangy (`tlonix-music`) and the World's music (`tlonix-world-music`) | `https://tlonix.com/audio/<recording>.mp3` | The first time a recording is played, or is next in a set; then it is kept in `~/.local/share/tlonix-music/recordings` | Which recording. Never what you typed or felt: words are read on the machine. | Do not open it and do not press play in the bar. What is kept plays without a network. Tracks made there, your own files and what you record stay on the machine; what you save goes to Downloads. |

Its window shows Klangy's own player, the files `klangy.orangecat.ch` serves,
from the machine's own disk (`music/nix/player.json` names the release), on
`127.0.0.1` to itself. It has no account there and sends that server nothing;
a link to it opens in your browser.

A website you turn into an app (`tlonix web add`):

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| `tlonix web add ADDRESS` | the address you typed, and up to four pictures its page names | When you type it, once; afterwards the site is asked only when you open it, by the browser or Virgil's window | Nothing but the request; the site sees the address it comes from | Do not type it; `tlonix web remove` takes the entry away |

Your account, after `tlonix account link` (nothing before it, and no account is needed for anything):

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| `tlonix account link` | `https://tlonix.com/api/computers/link` | When you type it and say yes, or tell Virgil to; your browser opens with the code. Then every 3 seconds until you typed the code, for at most ten minutes | Nothing about you or the computer: it asks for a code, and whether the code was answered | Ctrl+C |
| The hourly report (`tlonix-account-report.timer`, in your own session) | `https://tlonix.com/api/computers/report` | Once an hour while you are logged in, and when you type `tlonix account report` | The version of Tlonix, how its updates are going (one word), and since when that version is in use. No name of the computer or of you, no list of programs. | `tlonix account unlink`, or Unlink on your page |
| `tlonix account steer on` (`tlonix-account-listen.service`, in your own session) | `https://tlonix.com/api/computers/listen` | From then on while you are logged in: a question held open for 25 seconds, and the next. Nothing connects to the computer. | Which of the six things you allowed, and what came of what you asked, in one word | `tlonix account steer off` |
| `tlonix setup save` and `restore` without a file | `https://tlonix.com/api/computers/setup` | When you type it; `save` after it showed the setup and you said yes | The setup, encrypted on this computer with your phrase | Give it a FILE instead |

Printing, after a yes (`tlonix.printing.enable`, off by default):

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| CUPS and Avahi | The local network only (mDNS, `224.0.0.251` port 5353), then the printer you chose | When a program opens its print window or you look for printers; then when you print | "Which printers are here?", without a name; then the pages, to the printer | `tlonix.printing.enable = false`, or `"printing": false` in `tlonix.json` |

Firmware, after a yes (`tlonix.firmware.enable`, off by default):

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| fwupd | `https://cdn.fwupd.org` (the list) and `https://fwupd.org` (the files): the Linux Vendor Firmware Service | When you type `fwupdmgr refresh` or `fwupdmgr update`; never by itself | Which list or file. After an update it asks whether to send a report of how it went to `fwupd.org`; answer no and nothing is sent. | `tlonix.firmware.enable = false`, or `"firmware": false` in `tlonix.json` |

On your Loki account (`tlonix.loki.enable`: on in a new computer's `flake.nix`, off elsewhere), after you signed
in:

| Who | Calls | When | Sends | Off switch |
| --- | --- | --- | --- | --- |
| `tlonix-loki`, and Virgil once this computer is connected | `tlonix.loki.url` | When you sign in or ask for the status; when Virgil's window starts, and when you open "Virgil and models" | The computer's name, to get a code; then your key, to ask whose it is | Do not sign in |
| Loki's agent (`loki-agent`) | `tlonix.loki.url`; and whatever your AI tools call | Asks for work every few seconds, reports at least every five minutes | The computer's name, its processor, memory, disk and graphics cards, which programs use the most memory (by name), which AI tools and other tools for the work are there, whether they are signed in and on which plan, how many hidden browsers a finished job left running and what they use, the AI sessions open on it, and the state of its projects; then what the work you sent it says. It also asks each AI tool a one-line question now and then to see that it answers, which counts on your account with that tool. | `tlonix-loki sign-out`, or `tlonix.loki.enable = false` |
| The screen helper (`loki-screen-helper`), with `tlonix.loki.screenHelper` | `tlonix.loki.url` | When you are logged in on the desktop, after pairing; a live session only after you allow it on this computer | The machine id and key, to the Loki this computer joined; the picture of the screen, and the keys and clicks you allowed, for that session | `tlonix.loki.screenHelper = false`, or `tlonix-loki sign-out` |

That is the whole list. The Sun, the Moon, the stars and the place are
computed on the machine. `tlonix-look` and the installer open no connection.
Speech for Virgil is turned into text on the machine, unless you chose online
speech in his window.

The image's installer adds nothing to the list. It is Calamares with NixOS's
settings for it, and three things those settings can do over the network are
taken out: looking up where you are, checking that a server answers, and
sending a log somewhere. Its job opens no connection of its own; the machine
is built by Nix from what is on the stick, and Nix fetches only what is
missing there (the `install` test has no network card, so for the machine it
installs that is nothing). The addresses left in its settings are this
project's pages, behind two buttons you may click (`installer` lists them).

Two things Tlonix switches **off** that a plain NixOS with Plasma has on:

- `services.geoclue2`, the location service. Asked by a program, it sends the
  Wi-Fi networks in range to a server to learn where the machine is. Tlonix
  takes its place from the time zone instead.
- `services.fwupd`, the firmware updater, which fetches the list of firmware
  from the Linux Vendor Firmware Service once a day. If you want firmware
  updates from inside the system, `tlonix.firmware.enable = true;` brings it
  back without that daily fetch.

`tlonix.ai.local.enable` is off by default; switched on, it runs Ollama,
which is somebody else's program and not covered by this ledger. Switching
it on downloads `tlonix.ai.local.model` from ollama.com once, when the
system switches (`ollama-model-loader.service`); after that the model runs
without the network. A model from Virgil's Models page is run by a separate
Ollama, started as the person when it is needed, on `127.0.0.1`, with its
cloud features switched off.

## Privileges

Tlonix does not make anybody root by another name.

- It creates no person's account and adds nobody to any group. A service may
  have an account of the system's, which nobody can log in to: `rtkit`, which
  gives the sound precedence over other work; `fwupd-refresh`, with
  `tlonix.firmware.enable`; `qemu-libvirtd`, with Virtual Machine Manager.
- `nix.settings.trusted-users` stays as NixOS ships it: `root` only. A trusted
  user can make Nix run anything as root, so being one is the same as being
  root; a desktop does not need it.
- It does not switch Docker on. Membership of the `docker` group is also the
  same as being root (a container can be given the whole disk).
  `tlonix.containers.enable` gives the same commands without that: containers
  run as the person who starts them.
- A computer linked to an account can do nothing more than before, and the
  website cannot reach it: only the computer ever asks. The key lies in
  `~/.local/state/tlonix/account.json`, which only you can read. It can say how
  the computer is, and keep and fetch your encrypted setups; it cannot sign in
  as you. Whoever steals it could make the computer look up to date, or push
  your setups out with junk; they could not read one, nor make one your phrase
  opens. Unlink on your page ends it at once.
- A setup file from somebody else can name apps, settings of the look and keys
  from Tlonix's own lists, and nothing else: no command, path or address. One
  wrong thing in it, and it is refused whole.

## The sky: what is computed and how close it is

`contents/ui/astro.js` computes where the Sun and the Moon are from the clock
and the place: the Astronomical Almanac's low-precision formula for the Sun,
and for the Moon the main periodic terms of Meeus, "Astronomical Algorithms",
chapter 47, moved from the Earth's centre to the place on its surface
(parallax). `tlonix-look` uses the same Sun.

Measured against PyEphem 4.2.1 at 1,000 random moments between 2026 and 2035
and random places on Earth (apparent places of date as seen from the surface,
no refraction, sea level):

| | Mean distance | Worst | The build fails above |
| --- | --- | --- | --- |
| Sun, place in the sky | 0.004° | 0.012° | 0.03° |
| Sun, height above the horizon | 0.003° | 0.011° | 0.03° |
| Moon, place in the sky | 0.015° | 0.028° | 0.1° |
| Moon, height above the horizon | 0.008° | 0.029° | 0.1° |
| Moon, lit part (0 to 1) | 0.0006 | 0.0015 | 0.005 |

For scale: the Sun and the Moon are each about 0.5° wide, and the Sun moves
its own width in two minutes. The stored values are
[`tests/astro-reference.json`](tests/astro-reference.json), made by
[`tests/make-astro-reference.py`](tests/make-astro-reference.py); the check
is `nix build .#checks.x86_64-linux.astro` and its result is this table's
numbers.

What that does not say:

- **It is a drawing, not a planetarium.** The picture looks south and shows a
  part of the sky. The stars, the planets and the Moon stand in it where they
  stand in yours; when the Moon is up but outside the picture it is kept at
  the edge it is behind. The Sun is at its real height and on its real side,
  on a scale that fits a screen. South of the equator the Moon follows that
  scale too.
- **Refraction is not modelled.** Near the horizon the air lifts the Sun and
  the Moon by about half a degree, so the real ones rise a few minutes
  earlier and set a few minutes later than the drawn ones.
- **Stars**: every star is a catalogued one (the Yale Bright Star Catalogue,
  the same data as the website's sky), with the figures of all 88
  constellations, at their positions for the year 2000, placed for your place
  and the hour. They are not corrected for the slow drift since then (about
  0.4 degree by now). The band of the Milky Way lies where it lies in your
  sky; its grain is a pattern.
- **Planets**: Mercury, Venus, Mars, Jupiter and Saturn, where they are.
- **No eclipses**, no height above the sea.
- The World under the sky and the molecules' places are imagined; the molecules' structures are real. The weather is what Open-Meteo reports for the
  cell, or, with the weather off or the network away, a calm sky with a few
  clouds.

## What it costs

Measured, not estimated; where a number is missing it says so.

- **With a graphics card**, measured on one laptop (Intel Iris Xe, the
  graphics built into an 11th-generation Core processor; 1920x1080; Mesa
  26.3; the wallpaper running under KWin, drawing as fast as it could). One
  drawing of the night sky and the World costs, in thousandths of a second,
  at the half, three-quarter and full sizes:

  | World | half | three quarters | full | three quarters, in rain |
  | --- | --- | --- | --- | --- |
  | Lake of stars | 5 | 9 | 13 | 11 |
  | Neuron forest | 5 | 8 | 11 | 9 |
  | Biomechanical cathedral | 7 | 12 | 22 | 14 |
  | Molecule garden | 6 | 10 | 16 | 12 |
  | The garden of forking paths | 6 | 12 | 19 | 14 |
  | Uqbar | 5 | 7 | 10 | 9 |
  | The wheel over the sea | 4 | 7 | 11 | 11 |
  | The Library of Babel | 4 | 7 | 10 | 8 |

  About 4 of each is the night sky itself, with its stars; at dusk every
  figure is 4 to 5 less. The same program drawing nothing took 6, which is
  taken off. Other programs were using the same graphics while this was
  measured, so these are upper bounds.

  Since 26 December 2026 the sky is drawn twice a second and not at every
  step of the World, and three Worlds are drawn anew. Counted again that day
  at 1920x1080 and three quarters size, at night, by the time Linux says the
  graphics worked for it (nothing taken off): the Library 8 to 11, Hearth
  lane 13, the Rain quarter 15 (24 and 23 before the next sentence was
  true). Those three stand still, so what stands where is worked out once,
  for each pixel, and kept (`"bake": "frame"` in the manifest, `keep(uv)` in
  the World); afterwards only the light is worked out. Where that cannot be
  kept, the World searches every time and looks the same.

  In rain on three screens of 1920x1080 at three quarters size, with other
  programs busy, Hearth lane came 14 to 15 times a second while the World and
  its enlarging were done again for every step of the rain, and 18 to 22
  times since they are kept, for a tenth less of the graphics' time.

  With a World drawn 2 to 12 times a
  second in calm weather, that keeps the graphics busy between 1 and 13
  percent of the time at night; in rain, at 30 a second and
  three quarters size, a quarter to four tenths of it. Qt shows each new
  drawing with a second, empty frame, so the screen is refreshed twice for
  each. Processor use and battery life have not been measured.
- **What the wallpaper chose there**, by its own measurement (below), on a
  later day when the laptop was busier: its real desktop was drawing Worlds
  in rain on two screens and other programs used the graphics, while the
  wallpaper under test ran beside them in windows of 1920x1080 (`desks.qml`,
  see "Run the checks"). One desktop: every World kept the size it starts
  at (the cathedral, the two gardens and the Library three quarters, the
  others full size), coming 25 to 30 times a second while drawn twice over,
  where 22 are asked for. In rain the Molecule garden stayed at three
  quarters and thirty frames a second. Two desktops in rain:
  both at half size, thirty a second. Three desktops in rain, started at
  once while something else kept the computer busy for the first twelve
  seconds: all three at half size and fifteen a second, the garden and the
  cathedral alike. None was held still. The version before held the garden
  still in that same case, on all three: it measured while the shell was
  starting, all three at once, and timed single frames, which on a screen
  says little (see "How it measures").
- **Three screens, since 26 December 2026**, on the same laptop, its own
  desktop running beside the test: the Library, 1920x1080 on each, is drawn at
  every pixel on all three 50 seconds after the first start (24.8 times a
  second drawn twice over, 17 wanted); Hearth lane, the heavier one, at three
  quarters on all three (15 to 21, 14 wanted), while other programs kept the
  processor more than busy. Before that the largest of its real
  screens stayed at half size.
- **Without any graphics card** the World is held still from the start,
  and nothing is measured: the processor could often move it, and would do
  little else. The wallpaper looks where Linux lists a graphics card that can
  draw (`/sys/class/drm`), and says in the journal what it found. The World
  is then drawn once, and again when the sky has moved on (every two
  minutes). Choosing a Detail other than "Automatic" in the wallpaper's
  settings moves it all the same. The `desktop` test runs on such a machine
  (4 virtual processors, the screen drawn in software, 1280x800), waits for
  that line, and then counts what Plasma's shell uses over 60 seconds
  (`MEASURED` in its log; each run prints its own number). With the World
  held still that was less than one percent of one processor core in two
  runs. The first version, which drew thirty times a second whatever the
  machine, used 1.6 to 2.3 cores there.
- **Memory**: the test machine runs the desktop in 4 GiB.
- **Disk**: the Tlonix test system is 7.6 GiB (`nix path-info -Sh`), against
  1.0 GiB for the plain machine without a desktop it was switched from.
  Nearly all of that is Plasma. NixOS keeps the earlier system as well.
- **The sky itself** is 1.1 MiB installed, the eight Worlds and their small
  pictures for the settings page included, and depends on nothing but the Qt
  and Plasma already on a Plasma desktop.
- **The switch** from a plain NixOS to Tlonix took one to two minutes on the
  test machine with every package already there. On a real machine the time
  is the download.

### How it measures

A wallpaper is on all day, on whatever computer it meets, so it finds out
for itself what that computer can draw, and writes what it found to the
journal with the numbers (`journalctl --user -b | grep "Tlonix Sky"`: the
World, the screen and its size, the size drawn at, how many desktops were
drawing, how many drawings a second came of how many asked).

- **It counts, it does not time.** On a screen a frame is finished at the
  next refresh, so the time of one frame says "one refresh" or "two" and
  little in between; and the desktops of one shell wait for each other. What
  is counted is how many times a second the World was really drawn, against
  how many times it was asked for.
- **Not while the shell is starting.** Nothing is judged in the first 25
  seconds, and then only once frames come evenly (after half a minute more
  it is measured anyway, and the journal line says the frames were uneven).
- **One desktop at a time.** The screens share one graphics card, so the
  desktops take turns, each screen a few seconds after the one before it.
- **The size.** For two seconds the World is asked for thirty times a second
  and drawn twice over, the second time out of sight. If it then still comes
  twice as often as this weather asks for (at least 14 times a second, at most
  22), the size stays. If not, the World stands still for a second and a half
  and only empty frames are asked for: when even they do not come, the
  computer is busy with something else, nothing is concluded, and it is
  measured again a little later. Otherwise it is counted once more, and only
  then does the size step down, on every screen; but if another screen at
  least as large managed that size within the last two minutes, it is
  measured again first. The half size has nowhere to step to and is
  measured as it is. More pixels than the screen has are only for a computer
  that still manages 25.
- **The pace.** All the time the World is counted against what was asked. If
  twice in a row it came less than four fifths as often, something gives: in
  rain, snow or a strong wind first the size, then the pace: 30 a second,
  then 20, 15, 10, 6, 4. In that weather every desktop of the shell takes
  the step together.
- **Calm, as a last resort**: only when the half size cannot be drawn
  four times a second, or every drawing of it takes more than a tenth of a
  second. Even then the World first rests for a minute and is measured
  again; one bad moment is not a verdict. Then the look becomes Calm, and the
  World is measured again after five minutes, then every fifteen, and when
  the weather changes. Where the look Full was chosen by name, the World
  goes on moving and the journal says once that Calm would suit it better.
- **Back up again.** In the same rhythm (five minutes, then fifteen) a World
  that stepped down asks for more: a faster pace by trying it, the next size
  up by measuring it out of sight. The first time it asks after fifteen
  seconds. The largest screen asks, for all; a size that proved too much is
  left alone for an hour.
- **Kept.** What was found out for each World is in the wallpaper's settings
  (`Learnt`), so the next start begins there. It is measured again each time.

The `desks` check runs this without a graphics card, the wallpaper being
told that there is one: three small desktops started at once are measured
one at a time, none before 25 seconds, and all keep moving; one large
desktop rests, is measured again a minute later, and only then is its look
Calm. A third run leaves the wallpaper to look for itself: it finds no
graphics card and its look is Still, without measuring anything.

## When the computer struggles

`tlonix-steady` looks every ten seconds at how long the desktop itself had to
wait (the kernel's pressure numbers for its slice). A quiet computer gets one
line a minute, a struggling one a line every ten seconds with the busiest
services and apps, written to the disk at once: a frozen computer is switched
off by its button, and an ordinary log loses its last minutes to that. At the
next start it says whether the last session ended without a shutdown, whether
the button was pressed, and the likeliest cause, only as far as the notes
carry it. They are in `/var/lib/tlonix/steady`, readable by the computer's
administrators, at most 2 MB, and are sent nowhere, unless you press "Look
into it": then the cause and the busiest programs go with the question to the
model you chose. Virgil shows the last one in Settings, This computer.

A program that keeps memory so tight that half of the time is spent waiting
for it is closed by systemd-oomd, a background build already at 40 %. Virgil
says which one it was; `tlonix-steady` notes it too.

When the computer is back, Virgil says once, in a notice of one or two
sentences, what the newest note carries (`guide/server/struggle.mjs`), and
Settings › This computer looks into it, if you press the button.

## Undo

- **Back to the system before.** `sudo nixos-rebuild switch --rollback --no-reexec`
  switches to the system you had before the last rebuild. The boot menu of
  NixOS also lists the earlier systems. (`--no-reexec` makes the command use
  the program already installed; without it, it first tries to rebuild itself
  from a channel, which a machine set up from a flake does not have.)
- **A person's desktop is not part of the system.** Which wallpaper and which
  colours a person has is written in their home folder, and a rollback does
  not change it. If the sky is taken away while a desktop still names it, that
  desktop is black behind its panel until another wallpaper is chosen. So,
  before removing the look, each person runs:

  ```sh
  tlonix-look --leave
  ```

  It gives that desktop back to Plasma's own wallpaper, colours and panel
  style, wherever they are still as Tlonix set them, and tells `tlonix-look`
  to stay out. `tlonix-look --join` is the opposite. If the system is already
  gone: right-click the desktop, "Desktop and Wallpaper", and choose one.
- **For good.** Remove the Tlonix lines from `flake.nix` (or set
  `tlonix.enable = false`) and rebuild.
- **Only part of it.** Every piece is a default: choose another wallpaper,
  another colour scheme or another panel style in System Settings and Tlonix
  leaves it alone. `tlonix.look.enable = false` keeps the base without the
  desktop.

## Every claim and its check

Each line is run on every change by
[`.github/workflows/distro.yml`](../.github/workflows/distro.yml). The
commands on the left are the ones to type on a machine that runs Tlonix; the
`desktop` test types the same ones as an ordinary user.

| Claim | Check it yourself | Checked by |
| --- | --- | --- |
| It is Tlonix | `grep VARIANT /etc/os-release` | `desktop`, `becomes` |
| The sky is installed | `kpackagetool6 --type Plasma/Wallpaper --list --global \| grep com.tlonix.sky` | `desktop` |
| The sky is your wallpaper | `grep wallpaperplugin ~/.config/plasma-com.tlonix.shell-appletsrc` | `desktop`, `becomes` |
| Its shader is running | `journalctl --user -b \| grep "Tlonix Sky"` | `desktop`, `becomes` |
| The timer exists and ran | `systemctl --user list-timers tlonix-look.timer` | `desktop` |
| What the sun decided, and why | `tlonix-look --dry-run`, `journalctl --user -b -u tlonix-look.service` | `desktop`, `look` |
| The colours are the sun's | `kreadconfig6 --file kdeglobals --group General --key ColorScheme` | `desktop` |
| The terminals have the desktop's accent, and its light or dark if asked | `tlonix-colours`, `tlonix shell colours` | `colours`, `desktop` |
| A scheme chosen by hand is left alone | choose one, then `tlonix-look` | `desktop` |
| Nobody is trusted but root | `nix config show trusted-users` | `desktop`, `options` |
| The location service and the firmware updater are not there | `systemctl list-unit-files \| grep -E "geoclue\|fwupd"` prints nothing | `desktop`, `options` |
| With `tlonix.loki.enable` a person signs in once and the agent reports this computer, its graphics card and its AI tools to Loki (a stand-in for it); the key is in one file only they can read, on no command line and in no log; pairing keeps the machine id and key in `~/.loki`, mode 0600; without the option there is none of it. The screen helper's user unit exists only with `tlonix.loki.screenHelper` | `tlonix-loki status` | `loki` |
| After a yes a printer on the network is found and prints; the computer announces nothing; before the yes there is none of it | `lpstat -e` | `printing`, `options` |
| Three places open a connection: the sky's and the clock's weather, to one address, and the news feeds you add to the clock | `nix build github:bitbaum/tlonix#checks.x86_64-linux.ledger && cat result` | `ledger` |
| A place is rounded to 0.1 degree; no place, no sky | | `options`, `look`, `preview` |
| The Sun and the Moon are where an ephemeris says | `nix build github:bitbaum/tlonix#checks.x86_64-linux.astro && cat result` | `astro` |
| The shaders are compiled from source and draw: the sky, and every World at dusk and at night | | `sky`, `preview` |
| Today's World is the same one on the desktop and on the website, every day | `nix build github:bitbaum/tlonix#checks.x86_64-linux.worlds && cat result` | `worlds` |
| A World is lit on the desktop as it is on the website | | `worlds` |
| Desktops measure the graphics card one at a time; the look becomes Calm only after two measurements a minute apart | `nix build github:bitbaum/tlonix#checks.x86_64-linux.desks && cat result/small result/large result/none` | `desks` |
| With no graphics card the look is Still, and the journal says so | `journalctl --user -b \| grep "Tlonix Sky"` | `desktop`, `desks` |
| The three looks can be asked for by name, and each says so in the journal | `tlonix-sky look calm`, then `journalctl --user -b \| grep "the look is"` | `desktop` |
| `tlonix.sky.look` sets the look a desktop starts with | | `options` |
| A click on the emblem, Meta+Shift+W, `tlonix-sky world next` and Virgil each go to another World | `tlonix-sky world next`, then `tlonix-sky` | `desktop` |
| On the way to another World no frame is dark, the first is still the old World, and each of the three ways arrives | `nix build github:bitbaum/tlonix#checks.x86_64-linux.travel && cat result/log` | `travel` |
| The colour schemes' text can be read: 7:1 on every surface, 4.5:1 for the gold as text and for text on the gold | | `look` (the build of the schemes fails otherwise) |
| The archive installs with `kpackagetool6`, and with `nix run` | | `sky-install`, and `nix run .#install-sky` on Ubuntu |
| On a Plasma without Tlonix, the installer installs, selects and removes the sky | | `desktop` |
| A plain NixOS becomes Tlonix by the documented commands | | `becomes` |
| The screen locks, and the password opens it | `loginctl lock-session`, then `journalctl -b \| grep -e "built-in locker" -e "Path traversal"` prints nothing | `desktop` |
| The locked screen tells numbers and no words | `cat $XDG_RUNTIME_DIR/tlonix-waiting.ini` after it was locked | `desktop` |
| The login, the locked screen, the launcher, the notices, the player and the clock's panel fit every screen from 800x480 up (the login and the locked screen to 3840x2160, the others to 3440x1440), also standing upright, with letters twice as large, and in German | `nix build github:bitbaum/tlonix#checks.x86_64-linux.any-screen` | `any-screen` |
| No Tlonix package installs into a folder that belongs to another package | `nix build github:bitbaum/tlonix#checks.x86_64-linux.own-folders && cat result` | `own-folders`, `desktop` |
| Virgil runs as each person, opens once by himself, shows on Meta+Space (Toggle on D-Bus); a setting is tried live, undone exactly, kept in `~/.config/tlonix/settings.json` and listed in Recently | `systemctl --user status tlonix-guide`, `tlonix-guide try animationSpeed 0.5`, `tlonix-guide undo` | `becomes`, `desktop` |
| The desktop starts six times in a row and never crashes; broken on purpose, a plain one starts in its place, says so, and leaves the panels alone | `systemctl --user status tlonix-desktop-rescue` | `desktop`, `becomes`, `image` |
| One yes allows one closed program and no other; every closed app Virgil offers names all it is made of; Bluetooth, git, the loader for foreign programs and the rule for boards are on, and a line of yours turns each off | `nix build .#checks.x86_64-linux.builders` | `builders` |
| Every app Virgil offers is in this NixOS, not broken, runs here, and has the licence the shop says; one that needs more than its package says so before the yes and gets that and no more: the ports named and no other, nobody in a group | `nix build .#checks.x86_64-linux.apps` | `apps` |
| A backup comes back on an empty computer with only the drive and the phrase, every file, right and date; nothing on the drive names a file, a person or a computer; a drive pulled out, full, wiped, or shared by two computers loses nothing; one that is failing gives back the rest, and says which files are not whole; a restore writes over nothing; nothing of it starts before it is set up (plain folders stand in for the computers and the drive) | `tlonix backup status`, `tlonix backup check` | `backup` |
| A project gets its own tools by what its folder holds or by name, after a yes, over no file that is there, and git is offered only the two files; every kind's packages exist and are free; git is set up by questions; each coding helper starts by its real name | `tlonix env --list`, `tlonix doctor` | `projects` |
| The terminal: history search, folders by a few letters and the prompt are there in a real interactive shell; a person's own settings win; plain means none of it | `tlonix shell status` | `shell` |
| Tiles: two windows share the screen, swap places by keyboard, and are free again | `tlonix-tiles status` | `desktop` |
| Four desktops; a window sent to the third is there; full screen and back; on top and on every desktop and back, in the tiles too; the terminal over everything comes, hides and still has its text; Ctrl+C copies or stops; the text in a picture is read | `tlonix-keys list` | `desktop` |
| The keys have one definition, no duplicate, and no unintended Plasma clash; Meta+Return opens the terminal and Meta+K opens the sheet with Virgil stopped, and Ctrl+. does not start him | `tlonix-keys list` | `keys`, `desktop` |
| Virgil changes a real sound output and the power mode and puts them back; a resolution nobody keeps goes back by itself after 15 seconds, one confirmed stays | `tlonix-guide try resolution 1024x768`, `tlonix-guide confirm` | `desktop` |
| Nothing is sent before the computer is linked; what is said is shown first, and is what is sent; the key is in a file for its owner alone, never on the screen, and follows no redirect; unlinked on the website, it is thrown away here | `tlonix account report` | `account`, `ledger` |
| A setup is shown before it is saved, and is sealed before it leaves; restoring compares, asks, and hands the apps to Virgil; a hostile file is refused whole | `tlonix setup show` | `account` |
| The computer says what it is and which of its parts work, each with a verdict; the report about it holds no serial number, network address or name | `tlonix doctor`, `tlonix doctor --report` | `cli` (a made-up laptop) |
| Virgil's addresses are this machine's, a provider's only with your key or plan, and OrangeCat's and Loki's only when you signed in | `nix build github:bitbaum/tlonix#checks.x86_64-linux.ledger && cat result` | `ledger` |
| Earlier systems are listed, and one command goes back | `sudo nixos-rebuild list-generations` | `desktop`, `becomes` |
| On two processors with fourteen programs wanting all of them, the desktop's own work gets over five times what the programs get; after a power-off without a shutdown the next start says so and names the busiest; an ordinary restart leaves no report | `tlonix-steady report` | `steady` |
| Leaving gives the desktop back; joining returns | `tlonix-look --leave`, `tlonix-look --join` | `desktop` |
| It evaluates for 64-bit Intel/AMD and 64-bit ARM | `bash distro/ci/evaluate.sh x86_64-linux`, `bash distro/ci/evaluate.sh aarch64-linux` | the `sky` jobs |

The image's lines are run by
[`.github/workflows/image.yml`](../.github/workflows/image.yml): when the
image's files, the module or the template change, and every night. For a
change the image is packed fast (`.#iso-quick`: a tenth larger, the same
inside); at night it is packed as it is released (`.#iso`).

| Claim | Check it yourself | Checked by |
| --- | --- | --- |
| The image builds; its size and checksum; the files of a release give it back when joined | `nix build .#iso`, `bash distro/ci/image-files.sh result/iso/*.iso <an empty folder>` | the `image` job |
| Written to a stick with `dd`, it has a partition table and a partition firmware starts from | | the `image` job (the stick is a file) |
| A stick starts a computer under UEFI and lands on the Tlonix desktop, nobody asked for a password: the sky, the panel, Virgil | | `live` |
| Trying mounts nothing of the computer's disk; no SSH server, no location service | | `live` |
| One icon, "Install Tlonix", and it opens the installer | | `live` |
| The installer asks few things, opens the disk page with encryption ticked (LUKS2), sets no administrator password, erases nothing by itself | `nix build .#checks.x86_64-linux.installer && cat result` | `installer` |
| The installer looks nothing up on the network and its addresses are the project's own | the same | `installer` |
| What it writes is the template's `flake.nix`, a `flake.lock` naming what the image was built from, and your answers in `configuration.nix` | the same | `installer`, `install` |
| It installs on an empty disk with no network; the disk is encrypted; the machine starts from it, asks for the passphrase and reaches the desktop of the person it was installed for, with Virgil running, in their time zone, language and keyboard | | `install` |
| On an older computer (BIOS) the stick's menu says installing is untried there | | `live` (reads the menu's file) |

## Known limits

- **Tested on NixOS 26.11 only**, with Plasma 6.8 and Qt 6.12. The template
  puts a machine on NixOS 26.11; on an older NixOS that is an upgrade of the
  whole system, with everything NixOS's release notes say about it.
- **Other distributions are untested with a running Plasma.** CI installs the
  wallpaper's files on Ubuntu with `nix run`, but no Plasma is running there;
  the installer is run against a running Plasma on NixOS only (the `desktop`
  test, on a system without Tlonix's look). The shader is compiled with Qt
  6.12's tools; whether an older Qt loads it has not been tried. If it does not, the wallpaper is black and
  `journalctl --user -b | grep "Tlonix Sky"` says "the shader did not load".
- **64-bit ARM**: everything builds and the small checks run on it in CI. The
  two tests that boot a machine run on 64-bit Intel/AMD only.
- **The place needs Plasma's clock module** to read the time zone's name. On
  a desktop without it, give the place in the wallpaper's settings.
- **The test machines have no network**, so the weather call itself is not
  exercised by a test: the request's address and its switch are checked by
  reading the code (`ledger`), the drawing of each weather by `preview`.
  For Virgil the same: the local model and a provider are exercised against
  stand-ins in his own tests (`guide/test`), not for real, and a system
  change (build, password, switch) is not run in a test machine.
- **The boot menu** is NixOS's own and waits two seconds here. The `updates` test starts with
  systemd-boot; the other test machines start without a menu, and GRUB is
  not tried.
- **NVIDIA's driver was never tried on a card.** The checks show that the
  system can be put together with it (`machine`), not that a screen lights
  up. Laptops with two graphics chips are not set up.
- **One graphics card measured**, an integrated one, and neither processor
  use nor battery life on it (see "What it costs"). The stepping down to
  fewer pixels and a slower pace is tried on that card and, in the `desks`
  check, with no graphics card at all.
- **Several screens were tried as several windows** of the wallpaper on one
  screen of a compositor without a monitor, not on several real monitors.
  A shell with real ones may count differently; what it counts is in its
  journal.
- **A graphics card is looked for where Linux lists one.** A machine that
  lists one and draws with its processor all the same (a virtual machine
  with a virtual card and no acceleration) is measured like any other, and
  if its processor is fast it moves the World at a cost in processor time
  that we have not measured. On a system without `/sys/class/drm` the
  wallpaper finds no card and its look is Still; a look chosen by hand
  moves it.
- **The pointer does not reach the stars.** On Plasma's desktop the desktop's
  own layer (its icons) takes the pointer everywhere, and a wallpaper under
  it gets none, so the names of constellations and molecules are on the
  website and not here. The emblem feels the
  pointer because a small empty item of the wallpaper's, as big as the
  emblem, is handed to the desktop to keep on top.
- **The emblem is a door on Plasma's own desktop** (Folder View). Where an
  icon or a widget lies over it, and while widgets are being moved, it steps
  aside and is only a picture; the key, the menu, `tlonix-sky` and Virgil
  remain. On a desktop of another kind nothing is known about what lies
  there, and the emblem takes the click.
- **A World met for the first time takes a moment**: the graphics driver
  has to prepare its program, one to four seconds on the laptop measured
  here, and Plasma's shell waits meanwhile (the emblem brightens first, so
  the click is seen to be heard). The driver keeps what it prepared, and the
  next visit takes half a second. That wait is before the rings, not in them.
- **In the look Calm the rings open onto the whole new picture**, sky
  included, because the World is not drawn often enough there to be opened
  by itself. Where the two Worlds put the horizon at different heights, the
  Moon stands a little lower or higher inside the rings than outside until
  they have passed.
- **The way to another World has been watched in windows**, with and
  without a graphics card, and in the test machine by the pointer, the key,
  the terminal and Virgil, where the screen is drawn in software and so
  shows the cross-fade and the rings as slowly as software draws them. Sleep
  and waking on the way has not been tried: every step is timed by the
  clock, and none waits longer than eight seconds (thirty for a World's
  first drawing) before the new World simply stands there.
- **The key and `tlonix-sky` come with the Nix package.** The archive for
  other distributions (`install-sky`) brings the emblem, the menu and the
  settings.
- **Nix fetches the whole repository**, about 100 MB, nearly all of it the
  website that lives beside `distro/`. The Nix code is under 1 MB.
- **The lock screen was broken until this version.** Tlonix used to put one
  script into Plasma's own shell package
  (`share/plasma/shells/org.kde.plasma.desktop`). On NixOS that turns the
  package's folder into a folder of links, Plasma refuses to load the lock
  screen through them ("Path traversal attempt detected") and falls back to
  a plain locker that takes no password. Nothing of Tlonix's is installed
  into another package's folder any more: the check `own-folders` reads our
  packages for it, and the `desktop` test locks the screen, reads the
  journal for both messages and unlocks with the password.
- **The locked screen and the login are Tlonix's own, and the shell is a
  copy.** Plasma 6 takes its locked screen from its shell package and from
  nowhere else, so Tlonix installs `com.tlonix.shell`: Plasma's desktop
  shell copied when the package is built, with our locked screen in it, and
  names it in `plasmashellrc`. What follows from that: Plasma files a
  person's panels under the shell's name
  (`~/.config/plasma-com.tlonix.shell-appletsrc`), so theirs are copied
  across once before the desktop starts; and the copy is of the Plasma this
  system was built with, so it moves with every update.
- **Keys to tap have met no login on a real touch screen.** Where udev lists
  a touch screen, the login's screen is started with Plasma's on-screen
  keyboard, and each person's desktop is given it once; a computer without
  one starts neither. A touch screen that is found only after the login is
  drawn gets its keys at the next one. The disk's passphrase is asked
  before all of this and still needs a real keyboard.
- **The screen while the computer starts** (the emblem, and the question for
  the disk's passphrase) is the same from the stick and on an installed
  machine; Esc shows the text behind it, and `boot.plymouth.enable = false;`
  leaves it out.
- **Sleep has met no real laptop.** In the `desktop-look` test the kernel
  stops every program and wakes them after five seconds (its own trial,
  `pm_test`): then the screen is locked, and the desktop and Virgil are the
  ones from before. The virtual machine's devices do not sleep. What wakes a real one, a lid or a key, is untried.
  How long a laptop sleeps on its battery, and whether each one wakes, no
  virtual machine can say.
- **The image has met no real computer.** It is started and installed in
  virtual machines, under UEFI, with Secure Boot off. It is not signed, and
  an installed system is not either, so Secure Boot has to stay off.
- **The installer's window is not driven by a test.** `install` runs its job
  with the answers its pages would have collected
  (`tests/without-the-window/`), on a disk laid out by hand as the "Erase
  disk" choice lays it out, and sets the password as its last step does.
  The pages were looked at in the pictures `live` takes, up to the disk
  page. The newest Linux is installed too, and started; the menu's lines
  themselves are read, not chosen, so nobody has seen the desktop come up with
  plain graphics yet. Installing beside another system, into a chosen partition, or by
  hand is Calamares's own and untried here.
- **BIOS**: the image starts on such computers (it is laid out as NixOS's
  own image is, and that layout is also what makes it start from a stick),
  but installing there takes another path (GRUB) that no check has walked,
  and what that path needs is not on the stick: it would be downloaded.
- **An installed machine has not been rebuilt in a test.** The stick carries
  everything the first build needs; a later `nixos-rebuild` asks GitHub for
  Tlonix's source at the commit the image was built from, and the test
  machines have no network.
- **The stick's sky is Greenwich's** until you give your place in the
  wallpaper's settings: the stick cannot know where it is and does not ask
  the network. A time zone chosen on the stick changes the clock, not the
  sky. The installed machine's sky follows the time zone you install with.

## Layout

```
flake.nix, flake.lock     the flake (repository root); NixOS 26.11 and Loki, pinned
distro/modules/tlonix.nix the module
distro/modules/app-needs.nix  the apps that need more than their package, and
                          what (apps.nix switches it on)
distro/pkgs/sky/          the wallpaper: package/ is the Plasma package as it
                          is installed; default.nix compiles the shaders with
                          qsb and builds the time zone table (make-zones.py);
                          plasmoid.nix is the archive; install.nix the installer;
                          tlonix-sky.sh says a wish to the wallpaper (another
                          World, a look); shaders/portal.frag draws the rings
                          on the way to another World
distro/worlds/            the Worlds and the sky's own shader: a copy of the
                          website's worlds/ folder (its shader library, its
                          build tool, the registered Worlds), refreshed by
                          sync.sh and never edited here
distro/pkgs/cli/          the `tlonix` command: one command for the machine,
                          with --help on every level; hardware.sh is what
                          `tlonix doctor` says about the computer
distro/pkgs/shell/        what the shell in a terminal gets: history search,
                          folders by a few letters, the prompt
distro/modules/loki.nix   this computer on a Loki account (tlonix.loki)
distro/pkgs/loki/         Loki's agent, built from the commit in source.json
                          (update.mjs moves it), Loki Desktop for the screen
                          helper (desktop.nix, the flake input `loki` at that
                          commit), and `tlonix-loki`
distro/pkgs/look/         the colour schemes (generated from Breeze by
                          make-schemes.py, contrast checked), tlonix-look.py,
                          the terminals' colours (terminal.json, tlonix-colours.py),
                          and the script Plasma runs once per person
distro/template/          what `nix flake init -t` writes, and what the
                          image's installer writes
distro/iso/               the image: live.nix is the system on the stick,
                          installed.nix a machine as the installer leaves it
                          (the stick carries what that is built from,
                          including Loki's source),
                          lock.nix the flake.lock an installed machine starts
                          with, art.nix the pictures (the emblem, and the
                          name drawn as a logo), installer/ Calamares's
                          settings, pages and look, and the change to NixOS's
                          install job (the-machine-is-a-flake.patch)
distro/tests/             the checks; image.nix is the image's, and
                          without-the-window/ runs the installer's job with
                          no window
distro/ci/install-nix.sh  how the workflow installs Nix on a GitHub runner
distro/ci/app-size.py     what an app adds to a computer's disk, for the shop
distro/ci/image-files.sh  the files of a release, made from the image and
                          joined again
```

Everything drawn is made in code, here or on the website: the sky, the Moon
and the Worlds are shaders, the molecules are structures computed with RDKit
(`contents/ui/molecules.js`, written by `scripts/wallpaper-data.mjs`), and the emblem
(`art/emblem.svg`) is the project's own. The image's pictures are drawn when
it is built, from the emblem and from the name set in Cormorant SC, an open
typeface that comes with NixOS's packages. No picture from anywhere else is
included.

## Run the checks

```sh
bash distro/ci/evaluate.sh x86_64-linux          # everything evaluates; aarch64-linux too
nix build .#sky .#sky-plasmoid .#install-sky .#look
nix build .#cli .#checks.x86_64-linux.cli && cat result   # the `tlonix` command
nix build .#checks.x86_64-linux.loki && cat result        # a computer joins Loki
nix build .#checks.x86_64-linux.astro && cat result
nix build .#checks.x86_64-linux.ledger && cat result
nix build .#checks.x86_64-linux.worlds && cat result
nix build .#checks.x86_64-linux.desks && cat result/small result/large result/none
nix build .#checks.x86_64-linux.travel && cat result/log   # result/*.png: the rings
nix build .#checks.x86_64-linux.preview          # result/*.png: the sky, drawn
nix build .#checks.x86_64-linux.any-screen       # result/*/: login, locked screen, launcher, notices, player, clock at every size
nix build .#checks.x86_64-linux.words            # every sentence, in every language
nix build .#checks.x86_64-linux.desktop-look -L  # boots a machine; result/*.png
nix build .#checks.x86_64-linux.becomes -L       # a plain NixOS becomes Tlonix
nix build .#iso                                  # the image: result/iso/*.iso
nix build .#checks.x86_64-linux.installer && cat result
nix build .#checks.x86_64-linux.live -L          # starts the image; result/*.png
nix build .#checks.x86_64-linux.install -L       # installs it, starts the disk
```

`desks` takes five minutes: it watches three desktops, then one too large
to move, then one left to find that there is no graphics card, for as long
as the wallpaper takes to make up its mind. To watch
several desktops on a real graphics card, copy an installed wallpaper's
`contents` folder beside `tests/desks.qml` and run it with `qml`; its first
lines say how.

`travel` goes from one World to another in each of the three ways (through
the rings under the same sky, through the rings onto the whole new picture,
the cross-fade), takes a small picture every tenth of a second on the way
and fails if one of them is darker than both Worlds; then it keeps pictures
of the emblem under the pointer and of the rings at three points of the
way. `tests/travel.qml` is the program, and its first lines say how to watch
any other journey with it.

The others are `sky-install`, `look`, `options`, `keys` and `own-folders`. The two that boot a
machine need KVM (`ls /dev/kvm`) and take a few minutes each. The two that
start the image need KVM as well, 6 GiB of memory for their machine and
about 40 GiB of disk.

`preview` draws a day, a night, a snowfall and a southern sky under the
World of each of those days, then every World at dusk and at night, the sky
alone, rain over a World, the settings page and the "no place" notice, all
without a graphics card; `pkgs/sky/preview.qml` is the program it uses, and
its first lines say how to draw any other moment, weather, place and World
with it.
